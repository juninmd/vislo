//! The part of the natural file order that is about letters: names compare without case and, first,
//! without accents, so `Água` sits among the A's as it does in Explorer instead of after `Zebra`.

/// `name` in lower case with accents removed: what two names are compared by first.
pub fn letters(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    for c in name.chars().flat_map(char::to_lowercase) {
        match c {
            '\0'..='\x7f' => out.push(c),
            '\u{300}'..='\u{36f}' => {} // a combining accent: names written on macOS keep it apart from its letter
            _ => match plain(c) {
                Some(letters) => out.push_str(letters),
                None => out.push(c),
            },
        }
    }
    out
}

/// The unaccented letter (or pair) behind an accented Latin one.
fn plain(c: char) -> Option<&'static str> {
    Some(match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' | 'ª' => "a",
        'æ' => "ae",
        'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => "c",
        'ď' | 'đ' => "d",
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => "e",
        'ĝ' | 'ğ' | 'ġ' | 'ģ' => "g",
        'ĥ' | 'ħ' => "h",
        'ì' | 'í' | 'î' | 'ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' | 'ı' => "i",
        'ĵ' => "j",
        'ķ' => "k",
        'ĺ' | 'ļ' | 'ľ' | 'ŀ' | 'ł' => "l",
        'ñ' | 'ń' | 'ņ' | 'ň' => "n",
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ŏ' | 'ő' | 'º' => "o",
        'œ' => "oe",
        'ŕ' | 'ŗ' | 'ř' => "r",
        'ś' | 'ŝ' | 'ş' | 'š' | 'ș' => "s",
        'ß' => "ss",
        'ţ' | 'ť' | 'ŧ' | 'ț' => "t",
        'ù' | 'ú' | 'û' | 'ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => "u",
        'ŵ' => "w",
        'ý' | 'ÿ' | 'ŷ' => "y",
        'ź' | 'ż' | 'ž' => "z",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accents_and_case_are_dropped_and_everything_else_is_kept() {
        assert_eq!(letters("ÁLBUM Praça 07.JPG"), "album praca 07.jpg");
        assert_eq!(letters("Łódź_größe-Œuvre.png"), "lodz_grosse-oeuvre.png");
        assert_eq!(letters("İstanbul.jpg"), "istanbul.jpg");
        assert_eq!(letters("σοφια 写真 ёж.png"), "σοφια 写真 ёж.png");
    }

    #[test]
    fn an_accent_kept_apart_from_its_letter_reads_the_same() {
        assert_eq!(letters("Prac\u{327}a.jpg"), letters("Praça.jpg"));
        assert_eq!(letters("A\u{301}gua.jpg"), letters("Água.jpg"));
    }
}
