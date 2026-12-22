//! Decoding for everything the webview cannot show itself, and for thumbnails of everything.

use crate::{formats::{EXTRA_EXTENSIONS, RAW_EXTENSIONS}, ani, bilevel, blp, codecs, dcx, ddsbc, dicom, djvu, dpx, exif_info, fits, fli, gbr, gdip, iff, jng, jpeg_scaled, jpegls, ktx, layered, mng, pict, psb, raw, sunras, wic, xcf, xwd};
use image::{DynamicImage, ImageError, ImageReader, Limits};
use std::io::Read;
use std::path::Path;

/// Ceiling for decoded pixels (RGBA, so about 600 MB): bigger files are refused, not attempted.
const MAX_PIXELS: u64 = 150_000_000;
pub const MAX_ALLOC: u64 = 1 << 30;
/// Camera RAW containers are scanned in memory for their embedded preview; cap the whole-file read.
const MAX_RAW_BYTES: u64 = 512 << 20;
pub const TOO_LARGE: &str = "Image is too large";

fn describe(e: ImageError) -> String {
    match e {
        ImageError::Limits(_) => TOO_LARGE.to_string(),
        other => other.to_string(),
    }
}

pub(crate) fn ext(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}

/// Reader for `path`; Targa has no magic number, so its extensions name the format whenever sniffing finds nothing
/// built in (a Targa with a 10-byte image ID looks like PCX to the extra decoders).
fn open_reader(path: &Path, ext: &str) -> std::io::Result<ImageReader<std::io::BufReader<std::fs::File>>> {
    codecs::register_extras();
    let mut reader = ImageReader::open(path).and_then(ImageReader::with_guessed_format)?;
    if reader.format().is_none() && matches!(ext, "tga" | "vda" | "icb" | "vst") {
        reader.set_format(image::ImageFormat::Tga);
    }
    if EXTRA_EXTENSIONS.contains(&ext) {
        // Their decoders size buffers their own way (SGI assumes 8 bytes a pixel), so the 512 MiB default would
        // refuse files `MAX_PIXELS` allows; `load` applies the real limits.
        reader.no_limits();
    }
    Ok(reader)
}

pub(crate) fn is_raw(ext: &str) -> bool {
    RAW_EXTENSIONS.contains(&ext)
}

/// Linear-light steps in the sRGB table: fine enough that the steep start of the curve stays within
/// one 8-bit level of the exact formula.
const SRGB_STEPS: usize = 1 << 14;

/// Exact linear-to-sRGB transfer for one channel already clamped to 0..=1.
fn srgb_exact(c: f32) -> u8 {
    let s = if c <= 0.003_130_8 { c * 12.92 } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 };
    (s * 255.0 + 0.5) as u8
}

/// One table lookup per channel instead of a `powf`: a 24 MP HDR has 72 million of them.
fn srgb(c: f32) -> u8 {
    static TABLE: std::sync::OnceLock<Vec<u8>> = std::sync::OnceLock::new();
    let table = TABLE.get_or_init(|| (0..=SRGB_STEPS).map(|i| srgb_exact(i as f32 / SRGB_STEPS as f32)).collect());
    // NaN clamps to NaN and casts to 0: black, as the exact formula gives.
    table[(c.clamp(0.0, 1.0) * SRGB_STEPS as f32 + 0.5) as usize]
}

/// HDR/EXR decode to linear floats; the webview needs 8-bit sRGB (highlights above 1.0 clip).
/// Writes the 8-bit buffer in one pass straight from the float one, with no intermediate copies.
pub fn to_display(img: DynamicImage) -> DynamicImage {
    let (w, h) = (img.width(), img.height());
    match img {
        DynamicImage::ImageRgb32F(f) => {
            let raw = f.as_raw().iter().map(|&c| srgb(c)).collect();
            DynamicImage::ImageRgb8(image::RgbImage::from_raw(w, h, raw).expect("3 channels per pixel"))
        }
        DynamicImage::ImageRgba32F(f) => {
            let mut raw = Vec::with_capacity(f.as_raw().len());
            for p in f.as_raw().as_chunks::<4>().0 {
                raw.extend([srgb(p[0]), srgb(p[1]), srgb(p[2]), (p[3].clamp(0.0, 1.0) * 255.0 + 0.5) as u8]);
            }
            DynamicImage::ImageRgba8(image::RgbaImage::from_raw(w, h, raw).expect("4 channels per pixel"))
        }
        other => other,
    }
}

fn upright(img: DynamicImage, orientation: u8) -> DynamicImage {
    match image::metadata::Orientation::from_exif(orientation) {
        Some(o) => {
            let mut img = img;
            img.apply_orientation(o);
            img
        }
        None => img,
    }
}

fn decode_psd(path: &Path) -> Result<DynamicImage, String> {
    // Header: signature, version, 6 reserved, channels, then height and width (big endian). Read on
    // its own first, so an oversized file is refused before the whole of it is loaded into memory.
    let mut head = [0u8; 22];
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    if file.read_exact(&mut head).is_ok() {
        let h = u64::from(u32::from_be_bytes([head[14], head[15], head[16], head[17]]));
        let w = u64::from(u32::from_be_bytes([head[18], head[19], head[20], head[21]]));
        if w * h > MAX_PIXELS {
            return Err(TOO_LARGE.to_string());
        }
    }
    drop(file);
    // The merged picture is what is shown. The crate parses every layer first and gives up (or panics) on ones it does
    // not know, such as zip-compressed layers, so it is only asked for the colour modes the direct reader lacks.
    if let Ok(img) = psb::decode(path, MAX_PIXELS) {
        return Ok(img);
    }
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    let psd = psd::Psd::from_bytes(&bytes).map_err(|e| e.to_string())?;
    let (w, h) = (psd.width(), psd.height());
    image::RgbaImage::from_raw(w, h, psd.rgba())
        .map(DynamicImage::ImageRgba8)
        .ok_or_else(|| "PSD pixel buffer has the wrong size".to_string())
}

/// Decodes a JPEG already in memory (RAW preview or EXIF thumbnail) under the same limits as a file.
fn decode_jpeg_limited(jpeg: &[u8]) -> Result<DynamicImage, String> {
    let (w, h) = ImageReader::with_format(std::io::Cursor::new(jpeg), image::ImageFormat::Jpeg)
        .into_dimensions()
        .map_err(describe)?;
    if u64::from(w).saturating_mul(u64::from(h)) > MAX_PIXELS {
        return Err(TOO_LARGE.to_string());
    }
    let mut reader = ImageReader::with_format(std::io::Cursor::new(jpeg), image::ImageFormat::Jpeg);
    let mut limits = Limits::default();
    limits.max_alloc = Some(MAX_ALLOC);
    reader.limits(limits);
    reader.decode().map_err(describe)
}

fn read_raw(path: &Path) -> Result<Vec<u8>, String> {
    read_raw_up_to(path, MAX_RAW_BYTES)
}

fn read_raw_up_to(path: &Path, max_bytes: u64) -> Result<Vec<u8>, String> {
    let len = std::fs::metadata(path).map_err(|e| e.to_string())?.len();
    if len > max_bytes {
        return Err(TOO_LARGE.to_string());
    }
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::with_capacity(len as usize);
    file.take(max_bytes + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max_bytes {
        return Err(TOO_LARGE.to_string());
    }
    Ok(bytes)
}

/// The embedded preview and the orientation stored beside it, for containers the EXIF reader
/// cannot open directly (RAF, CRW, MRW, X3F ...).
fn decode_raw_preview(path: &Path) -> Result<(DynamicImage, Option<u8>), String> {
    let bytes = read_raw(path)?;
    let jpeg = raw::largest_embedded_jpeg(&bytes).ok_or("no embedded preview in this RAW file")?;
    let own = exif_info::read_bytes(jpeg).map(|e| exif_info::orientation(&e));
    let img = decode_jpeg_limited(jpeg)?;
    Ok((img, own))
}

/// Full-resolution, upright pixels for any supported format.
pub fn load(path: &Path) -> Result<DynamicImage, String> {
    let ext = ext(path);
    let mut preview_orientation = None;
    let img = if ext == "psd" {
        decode_psd(path)?
    } else if matches!(ext.as_str(), "ras" | "sun") {
        sunras::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "fits" | "fit" | "fts") {
        fits::decode(path, MAX_PIXELS)?
    } else if ext == "xcf" {
        xcf::decode(path, MAX_PIXELS)?
    } else if ext == "jls" {
        jpegls::decode(path, MAX_PIXELS)?
    } else if ext == "dds" && ddsbc::applies(path) {
        ddsbc::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "ktx" | "ktx2") {
        ktx::decode(path, MAX_PIXELS)?
    } else if ext == "ani" {
        ani::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "iff" | "lbm" | "ilbm") {
        iff::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "pct" | "pict") {
        pict::decode(path, MAX_PIXELS)?
    } else if ext == "blp" {
        blp::decode(path, MAX_PIXELS)?
    } else if ext == "dcx" {
        dcx::decode(path, MAX_PIXELS)?
    } else if ext == "gbr" {
        gbr::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "fli" | "flc") {
        fli::decode(path, MAX_PIXELS)?
    } else if ext == "jng" {
        jng::decode(path, MAX_PIXELS)?
    } else if ext == "mng" {
        mng::decode(path, MAX_PIXELS)?
    } else if ext == "xwd" {
        xwd::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "djvu" | "djv") {
        djvu::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "dcm" | "dicom") {
        dicom::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "wmf" | "emf") {
        gdip::decode(path, MAX_PIXELS)?
    } else if ext == "psb" {
        psb::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "jb2" | "jbig2") {
        bilevel::decode_jbig2(path, MAX_PIXELS)?
    } else if ext == "cals" {
        bilevel::decode_cals(path, MAX_PIXELS)?
    } else if ext == "dpx" {
        dpx::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "heic" | "heif" | "hif" | "jxr" | "wdp" | "hdp" | "wmp") {
        wic::decode(path, MAX_PIXELS)?
    } else if matches!(ext.as_str(), "ora" | "kra") {
        layered::decode(path, MAX_PIXELS)?
    } else if ext == "jxl" {
        to_display(codecs::decode_jxl(path, MAX_PIXELS)?)
    } else if matches!(ext.as_str(), "jp2" | "j2k" | "j2c" | "jpc" | "jpf" | "jpx") {
        codecs::decode_jp2(path, MAX_PIXELS)?
    } else if is_raw(&ext) {
        let (img, own) = decode_raw_preview(path)?;
        preview_orientation = own;
        img
    } else {
        // Check the header for every format: MAX_ALLOC alone would let a huge low-bit-depth raster
        // through (e.g. 200 MP grayscale is under 1 GiB), and the extra decoders ignore reader limits.
        let (w, h) = open_reader(path, &ext)
            .map_err(|e| e.to_string())?
            .into_dimensions()
            .map_err(describe)?;
        if u64::from(w).saturating_mul(u64::from(h)) > MAX_PIXELS {
            return Err(TOO_LARGE.to_string());
        }
        let mut reader = open_reader(path, &ext).map_err(|e| e.to_string())?;
        let mut limits = Limits::default();
        limits.max_alloc = Some(MAX_ALLOC);
        reader.limits(limits);
        to_display(reader.decode().map_err(describe)?)
    };
    // PNG/WebP/GIF orientation is ignored by browsers too, so only photo formats are rotated.
    let file_orientation = || exif_info::read(path).map(|e| exif_info::orientation(&e));
    let orientation = if is_photo(&ext) {
        file_orientation().or(preview_orientation).unwrap_or(1)
    } else {
        1
    };
    Ok(upright(img, orientation))
}

/// Upright pixels that are enough to be shrunk to fit `max_w` x `max_h` (also upright): for a JPEG that
/// will shrink by 4x or more, only the fraction of the picture the box needs is decoded.
/// The result may be larger than the box; callers still run `resize::fit`.
pub fn load_fit(path: &Path, max_w: u32, max_h: u32) -> Result<DynamicImage, String> {
    if is_jpeg(&ext(path)) {
        let orientation = exif_info::read(path).map_or(1, |e| exif_info::orientation(&e));
        let (bw, bh) = if (5..=8).contains(&orientation) { (max_h, max_w) } else { (max_w, max_h) }; // the box is upright, the raster is not
        if let Some(img) = jpeg_scaled::decode(path, bw, bh, MAX_PIXELS)? {
            return Ok(upright(img, orientation));
        }
    } else if is_raw(&ext(path)) {
        if let Some(img) = raw_preview_fit(path, max_w, max_h)? {
            return Ok(img);
        }
    }
    load(path)
}

/// A RAW file is shown through its largest embedded JPEG, which modern cameras store at full resolution: a thumbnail
/// of it gets the same reduced decode as a plain JPEG. `None` (preview missing or too small) leaves it to `load`.
fn raw_preview_fit(path: &Path, max_w: u32, max_h: u32) -> Result<Option<DynamicImage>, String> {
    let bytes = read_raw(path)?;
    let Some(jpeg) = raw::largest_embedded_jpeg(&bytes) else { return Ok(None) };
    // Same precedence as `load`: the RAW's own orientation, then the one stored beside the preview.
    let own = exif_info::read_bytes(jpeg).map(|e| exif_info::orientation(&e));
    let orientation = exif_info::read(path).map(|e| exif_info::orientation(&e)).or(own).unwrap_or(1);
    let (bw, bh) = if (5..=8).contains(&orientation) { (max_h, max_w) } else { (max_w, max_h) };
    Ok(jpeg_scaled::decode_from(jpeg, bw, bh, MAX_PIXELS)?.map(|img| upright(img, orientation)))
}

fn is_jpeg(ext: &str) -> bool {
    matches!(ext, "jpg" | "jpeg" | "jpe" | "jfif" | "jif" | "jfi" | "pjpeg" | "pjp")
}

fn is_photo(ext: &str) -> bool {
    // every JPEG spelling: the thumbnail path rotates by `is_jpeg`, so the full view must agree
    is_raw(ext) || is_jpeg(ext) || matches!(ext, "mpo" | "jps" | "tif" | "tiff")
}

/// Upright pixel size from the file header only (cheap); `None` when it cannot be known without
/// decoding (PSD, RAW previews).
pub fn dimensions(path: &Path) -> Option<(u32, u32)> {
    let ext = ext(path);
    if matches!(ext.as_str(), "svg" | "svgz") {
        return codecs::svg_dimensions(path);
    }
    if matches!(ext.as_str(), "psd" | "ora" | "kra" | "heic" | "heif" | "hif" | "jxr" | "wdp" | "hdp" | "wmp" | "ras" | "sun" | "fits" | "fit" | "fts" | "dpx" | "jb2" | "jbig2" | "cals" | "psb" | "wmf" | "emf" | "mng" | "djvu" | "djv" | "jng" | "pct" | "pict" | "iff" | "lbm" | "ilbm" | "ani" | "xwd" | "dcm" | "dicom" | "xcf" | "jls" | "ktx" | "ktx2" | "blp" | "dcx" | "gbr" | "fli" | "flc" | "jxl" | "jp2" | "j2k" | "j2c" | "jpc" | "jpf" | "jpx") || is_raw(&ext) {
        return None; // not readable from a header without a decoder
    }
    let (w, h) = open_reader(path, &ext).ok()?.into_dimensions().ok()?;
    let turned = is_photo(&ext)
        && exif_info::read(path).is_some_and(|e| (5..=8).contains(&exif_info::orientation(&e)));
    Some(if turned { (h, w) } else { (w, h) })
}

/// The EXIF preview of a photo, rotated upright, as JPEG; `None` when the file has none.
pub fn embedded_preview(path: &Path) -> Option<Vec<u8>> {
    let (exif, thumb) = exif_info::read_with_thumbnail(path)?;
    let img = decode_jpeg_limited(&thumb).ok()?;
    crate::resize::to_jpeg(&upright(img, exif_info::orientation(&exif)), 85).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::exif_info::tests::{field, jpeg_with_exif, tiff_block};
    use exif::{In, Tag, Value};
    use image::{codecs::jpeg::JpegEncoder, ExtendedColorType, GenericImageView};

    fn jpeg(w: u32, h: u32) -> Vec<u8> {
        let px: Vec<u8> = (0..w * h * 3).map(|i| (i % 200) as u8).collect();
        let mut out = Vec::new();
        JpegEncoder::new_with_quality(&mut out, 80)
            .encode(&px, w, h, ExtendedColorType::Rgb8)
            .unwrap();
        out
    }

    fn temp(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("vislo-decode-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn jpeg_orientation_6_is_rotated_upright() {
        let dir = temp("orient");
        let tiff = tiff_block(
            &[field(Tag::Orientation, In::PRIMARY, Value::Short(vec![6]))],
            None,
        );
        std::fs::write(dir.join("p.jpg"), jpeg_with_exif(&jpeg(40, 20), &tiff)).unwrap();
        assert_eq!(load(&dir.join("p.jpg")).unwrap().dimensions(), (20, 40));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn dimensions_come_from_the_header_and_follow_orientation() {
        let dir = temp("dims");
        let tiff = tiff_block(
            &[field(Tag::Orientation, In::PRIMARY, Value::Short(vec![6]))],
            None,
        );
        std::fs::write(dir.join("p.jpg"), jpeg_with_exif(&jpeg(40, 20), &tiff)).unwrap();
        assert_eq!(dimensions(&dir.join("p.jpg")), Some((20, 40)));
        std::fs::write(dir.join("flat.jpg"), jpeg(40, 20)).unwrap();
        assert_eq!(dimensions(&dir.join("flat.jpg")), Some((40, 20)));
        std::fs::write(dir.join("x.dng"), b"raw").unwrap();
        assert_eq!(dimensions(&dir.join("x.dng")), None);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn embedded_preview_is_extracted_and_oriented() {
        let dir = temp("preview");
        let thumb = jpeg(32, 16);
        let tiff = tiff_block(
            &[field(Tag::Orientation, In::PRIMARY, Value::Short(vec![6]))],
            Some(&thumb),
        );
        std::fs::write(dir.join("p.jpg"), jpeg_with_exif(&jpeg(400, 200), &tiff)).unwrap();
        let out = embedded_preview(&dir.join("p.jpg")).expect("preview");
        assert_eq!(
            image::load_from_memory(&out).unwrap().dimensions(),
            (16, 32)
        );
        std::fs::write(dir.join("plain.jpg"), jpeg(40, 20)).unwrap();
        assert!(embedded_preview(&dir.join("plain.jpg")).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn raw_files_show_their_largest_embedded_jpeg() {
        let dir = temp("raw");
        let mut blob = vec![0x49, 0x49, 0x2A, 0x00, 8, 0, 0, 0];
        blob.extend(jpeg(8, 8));
        blob.extend([0u8; 16]);
        blob.extend(jpeg(64, 48));
        std::fs::write(dir.join("shot.dng"), blob).unwrap();
        assert_eq!(load(&dir.join("shot.dng")).unwrap().dimensions(), (64, 48));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn raw_outside_a_tiff_container_is_turned_by_its_embedded_orientation() {
        let dir = temp("rawexif");
        let tiff = tiff_block(
            &[field(Tag::Orientation, In::PRIMARY, Value::Short(vec![6]))],
            None,
        );
        let mut blob = b"FUJIFILMCCD-RAW ".to_vec(); // RAF-like: not readable by the EXIF container reader
        blob.extend(jpeg_with_exif(&jpeg(64, 48), &tiff));
        std::fs::write(dir.join("shot.raf"), blob).unwrap();
        assert_eq!(load(&dir.join("shot.raf")).unwrap().dimensions(), (48, 64));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn raw_thumbnails_decode_the_preview_reduced_and_upright() {
        let dir = temp("rawfit");
        let tiff = tiff_block(&[field(Tag::Orientation, In::PRIMARY, Value::Short(vec![6]))], None);
        let mut blob = b"FUJIFILMCCD-RAW ".to_vec();
        blob.extend(jpeg_with_exif(&jpeg(1600, 1200), &tiff));
        let file = dir.join("shot.raf");
        std::fs::write(&file, blob).unwrap();
        // 1/8 of the turned 1200 x 1600 preview, instead of all of it.
        assert_eq!(load_fit(&file, 150, 200).unwrap().dimensions(), (150, 200));
        assert_eq!(load(&file).unwrap().dimensions(), (1200, 1600));
        // A box the preview barely exceeds takes the full decode, as a plain JPEG would.
        assert_eq!(load_fit(&file, 1000, 1000).unwrap().dimensions(), (1200, 1600));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn netpbm_qoi_and_farbfeld_decode_by_content() {
        let dir = temp("misc");
        for name in ["a.ppm", "b.pgm", "c.qoi", "d.ff", "e.pam"] {
            let px = DynamicImage::ImageRgba8(image::RgbaImage::from_pixel(
                5,
                3,
                image::Rgba([10, 20, 30, 255]),
            ));
            // farbfeld stores 16 bits per channel, the other encoders take 8
            if name.ends_with(".ff") {
                DynamicImage::ImageRgba16(px.to_rgba16())
                    .save(dir.join(name))
                    .unwrap()
            } else {
                px.save(dir.join(name)).unwrap()
            }
            assert_eq!(
                load(&dir.join(name)).unwrap().dimensions(),
                (5, 3),
                "{name}"
            );
            assert_eq!(dimensions(&dir.join(name)), Some((5, 3)), "{name}");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn srgb_table_stays_within_one_level_of_the_exact_curve() {
        for i in 0..=200_000 {
            let c = i as f32 / 200_000.0;
            let (fast, exact) = (srgb(c), srgb_exact(c));
            assert!(fast.abs_diff(exact) <= 1, "{c}: {fast} vs {exact}");
        }
        assert_eq!((srgb(-1.0), srgb(0.0), srgb(1.0), srgb(7.5), srgb(f32::NAN)), (0, 0, 255, 255, 0));
    }

    #[test]
    fn hdr_and_exr_are_tone_mapped_to_display_pixels() {
        let dir = temp("hdr");
        let half_grey = DynamicImage::ImageRgb32F(image::Rgb32FImage::from_pixel(
            4,
            2,
            image::Rgb([0.5, 0.5, 4.0]),
        ));
        for name in ["a.hdr", "b.exr"] {
            half_grey.save(dir.join(name)).unwrap();
            let img = load(&dir.join(name)).unwrap();
            assert_eq!(img.color(), image::ColorType::Rgb8, "{name}");
            let px = img.to_rgb8().get_pixel(0, 0).0;
            // linear 0.5 -> sRGB ~188 (a plain cast would give 127); values above 1.0 clip to white
            assert!((180..=195).contains(&px[0]), "{name}: {px:?}");
            assert_eq!(px[2], 255, "{name}");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn tiff_decodes_through_the_image_crate() {
        let dir = temp("tiff");
        image::RgbImage::from_pixel(12, 7, image::Rgb([1, 2, 3]))
            .save(dir.join("t.tif"))
            .unwrap();
        assert_eq!(load(&dir.join("t.tif")).unwrap().dimensions(), (12, 7));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn tga_has_no_magic_number_so_it_is_decoded_by_extension() {
        let dir = temp("tga");
        image::RgbImage::from_pixel(9, 5, image::Rgb([9, 8, 7]))
            .save(dir.join("t.tga"))
            .unwrap();
        assert_eq!(load(&dir.join("t.tga")).unwrap().dimensions(), (9, 5));
        assert_eq!(dimensions(&dir.join("t.tga")), Some((9, 5)));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn extension_aliases_and_new_codecs_reach_their_decoders() {
        use crate::codecs::tests::{bytes, JP2, JXL};
        let dir = temp("aliases");
        let mut raw = vec![0x49, 0x49, 0x2A, 0x00, 8, 0, 0, 0];
        raw.extend(jpeg(32, 24));
        for name in ["a.arq", "a.gpr", "a.ori", "a.k25"] {
            std::fs::write(dir.join(name), &raw).unwrap();
            assert_eq!(load(&dir.join(name)).unwrap().dimensions(), (32, 24), "{name}");
        }
        for name in ["a.vda", "a.icb", "a.vst"] {
            image::RgbImage::from_pixel(9, 5, image::Rgb([1, 2, 3])).save_with_format(dir.join(name), image::ImageFormat::Tga).unwrap();
            assert_eq!(load(&dir.join(name)).unwrap().dimensions(), (9, 5), "{name}");
        }
        std::fs::write(dir.join("a.jxl"), bytes(JXL)).unwrap();
        assert_eq!(load(&dir.join("a.jxl")).unwrap().dimensions(), (16, 8));
        for name in ["a.jp2", "a.j2k", "a.jpc"] {
            std::fs::write(dir.join(name), bytes(JP2)).unwrap();
            assert_eq!(load(&dir.join(name)).unwrap().dimensions(), (16, 8), "{name}");
        }
        std::fs::write(dir.join("v.svg"), r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"></svg>"#).unwrap();
        assert_eq!(dimensions(&dir.join("v.svg")), Some((30, 20)));
        assert!(load(&dir.join("v.svg")).is_err(), "SVG is served as-is to the webview, never rasterised here");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn hand_written_tga_header_decodes() {
        let dir = temp("tga2");
        let mut tga = vec![0u8; 18];
        tga[2] = 2; // uncompressed true-colour
        tga[12..14].copy_from_slice(&4u16.to_le_bytes());
        tga[14..16].copy_from_slice(&3u16.to_le_bytes());
        tga[16] = 24;
        tga[17] = 0x20; // top-left origin
        tga.extend(std::iter::repeat_n(0x80, 4 * 3 * 3));
        std::fs::write(dir.join("h.tga"), &tga).unwrap();
        let r = load(&dir.join("h.tga"));
        assert_eq!(r.map(|i| i.dimensions()), Ok((4, 3)));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn corrupt_files_error_instead_of_panicking() {
        let dir = temp("bad");
        std::fs::write(dir.join("bad.png"), b"not a png").unwrap();
        std::fs::write(dir.join("bad.psd"), b"8BPS-nope").unwrap();
        assert!(load(&dir.join("bad.png")).is_err());
        assert!(load(&dir.join("bad.psd")).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    fn crc32(bytes: &[u8]) -> u32 {
        let mut crc = !0u32;
        for b in bytes {
            crc ^= u32::from(*b);
            for _ in 0..8 {
                crc = if crc & 1 == 1 {
                    (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }

    #[test]
    fn absurd_dimensions_are_refused_as_too_large() {
        let dir = temp("huge");
        // A real 1x1 PNG whose IHDR claims 60000x60000: decoding it would need ~14 GB.
        let mut png = Vec::new();
        image::RgbImage::new(1, 1)
            .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .unwrap();
        png[16..20].copy_from_slice(&60000u32.to_be_bytes());
        png[20..24].copy_from_slice(&60000u32.to_be_bytes());
        let crc = crc32(&png[12..29]);
        png[29..33].copy_from_slice(&crc.to_be_bytes());
        std::fs::write(dir.join("huge.png"), &png).unwrap();
        assert_eq!(load(&dir.join("huge.png")).unwrap_err(), TOO_LARGE);

        let mut psd = b"8BPS".to_vec();
        psd.extend([0, 1, 0, 0, 0, 0, 0, 0, 0, 3]);
        psd.extend(50000u32.to_be_bytes());
        psd.extend(50000u32.to_be_bytes());
        std::fs::write(dir.join("huge.psd"), psd).unwrap();
        assert_eq!(load(&dir.join("huge.psd")).unwrap_err(), TOO_LARGE);

        // 200 MP RGB would fit under MAX_ALLOC, so only the header pixel cap refuses it.
        let mut wide = Vec::new();
        image::RgbImage::new(1, 1)
            .write_to(&mut std::io::Cursor::new(&mut wide), image::ImageFormat::Png)
            .unwrap();
        wide[16..20].copy_from_slice(&20000u32.to_be_bytes());
        wide[20..24].copy_from_slice(&10000u32.to_be_bytes());
        let crc = crc32(&wide[12..29]);
        wide[29..33].copy_from_slice(&crc.to_be_bytes());
        std::fs::write(dir.join("wide.png"), &wide).unwrap();
        assert_eq!(load(&dir.join("wide.png")).unwrap_err(), TOO_LARGE);
        let _ = std::fs::remove_dir_all(dir);
    }

    fn oversized_jpeg_header(w: u16, h: u16) -> Vec<u8> {
        let mut jpeg = jpeg(8, 8);
        let sof = jpeg
            .windows(2)
            .position(|w| w[0] == 0xFF && (0xC0..=0xC3).contains(&w[1]))
            .expect("SOF marker");
        jpeg[sof + 5..sof + 7].copy_from_slice(&h.to_be_bytes());
        jpeg[sof + 7..sof + 9].copy_from_slice(&w.to_be_bytes());
        jpeg
    }

    #[test]
    fn embedded_jpeg_previews_respect_the_pixel_limit() {
        assert_eq!(decode_jpeg_limited(&oversized_jpeg_header(20000, 10000)).unwrap_err(), TOO_LARGE);
        assert!(decode_jpeg_limited(&jpeg(8, 8)).is_ok());
    }

    #[test]
    fn raw_reads_are_capped_before_scanning() {
        let dir = temp("rawcap");
        let file = dir.join("huge.dng");
        std::fs::write(&file, vec![0u8; 17]).unwrap();
        assert_eq!(read_raw_up_to(&file, 16).unwrap_err(), TOO_LARGE);
        assert_eq!(read_raw_up_to(&file, 17).unwrap().len(), 17);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn every_jpeg_spelling_is_rotated_like_its_thumbnail() {
        for ext in ["jpg", "jif", "jfi", "pjpeg", "pjp"] {
            assert!(is_photo(ext), "{ext}");
        }
    }
}
