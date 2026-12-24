<div align="center">

<img src="app-icon.svg" alt="" width="96" height="96" />

# Vislo

**Um visualizador de imagens rápido e minimalista para Windows.**<br/>
Dê dois cliques numa foto e ela já está na tela. Navegue pela pasta, dê zoom de 1% a 10.000% e deixe o app se atualizar sozinho.

[![Release](https://img.shields.io/github/v/release/juninmd/vislo?style=for-the-badge&color=4da3ff&label=release)](https://github.com/juninmd/vislo/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/juninmd/vislo/release.yml?branch=main&style=for-the-badge&label=build)](https://github.com/juninmd/vislo/actions/workflows/release.yml)
[![Validate](https://img.shields.io/github/actions/workflow/status/juninmd/vislo/validate.yml?branch=main&style=for-the-badge&label=validate)](https://github.com/juninmd/vislo/actions/workflows/validate.yml)
[![Downloads](https://img.shields.io/github/downloads/juninmd/vislo/total?style=for-the-badge&color=2ea043)](https://github.com/juninmd/vislo/releases)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24c8db?style=for-the-badge)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-backend-dea584?style=for-the-badge)](https://www.rust-lang.org)
[![License: MIT](https://img.shields.io/github/license/juninmd/vislo?style=for-the-badge&color=2ea043)](LICENSE)

<br/>

<img src="assets/screenshots/viewer.png" alt="Vislo exibindo uma foto maximizada, com a barra superior e as setas de navegação" width="860" />

</div>

> **Dê dois cliques numa foto e ela já está na tela.** Folheie a pasta com as setas e dê zoom de 1% a 10.000% com a roda do mouse.

---

## O que é

Vislo é um app desktop (Tauri 2: backend em Rust, interface em TypeScript sem framework) para quem só quer **abrir uma
imagem e folhear a pasta dela**, sem biblioteca, sem edição e sem importação. Ele ataca a lentidão dos visualizadores
pesados: uma janela nativa mostra a imagem decodificada enquanto o WebView2 ainda está subindo, e um modo residente
reabre arquivos em dezenas de milissegundos. O escopo é pequeno de propósito: **ver ao abrir**.

## Índice

[Funcionalidades](#funcionalidades) · [Tour](#tour) · [Instalação](#instalação) · [Uso](#uso) ·
[Arquitetura](#arquitetura) · [Idiomas](#idiomas) · [Atualização automática](#atualização-automática) · [Atalhos](#atalhos-de-teclado-e-mouse) ·
[Desempenho](#por-que-é-rápido) · [Configuração](#configuração) · [Desenvolvimento](#desenvolvimento) ·
[Gates de CI](#gates-de-ci) · [Contribuindo](#contribuindo) · [Segurança](#segurança) · [Limitações](#limitações-conhecidas) ·
[Licença](#licença)

## Funcionalidades

* **Instantâneo.** Primeira tela em cerca de 100 ms para imagens típicas; o modo *keep ready* (residente na bandeja)
  reduz a reabertura para dezenas de milissegundos.
* **Fluido.** Animações suaves de slide, pré-carregamento antecipado, filmstrip 3D e um zoom que não dá saltos; menus, painéis,
  banner e filmstrip entram e saem com fade (só `opacity`/`transform`, sem layout) e respeitam "reduzir movimento".
* **Abre quase tudo.** JPEG, PNG, GIF, WebP, AVIF, SVG, JPEG XL, JPEG 2000, BMP, TIFF, PSD, HDR, EXR, 30 tipos de RAW de câmera e mais.
* **14 idiomas.** Inglês, português (Brasil), espanhol, francês, alemão, italiano, russo, turco, japonês, coreano, chinês
  simplificado e tradicional, polonês e holandês; segue o idioma do sistema ou troca em *Settings &rarr; Language*, na hora.
* **Autoatualizável.** Novas versões são encontradas, verificadas e instaladas a partir deste repositório, com um clique.
* **Abre maximizado**, sem barra de título, sobre fundo transparente escurecido; a barra superior move a janela e
  alterna entre maximizado e janela do tamanho da imagem (`F11` é tela cheia de verdade). *Settings &rarr; Open maximized* desliga isso.
* **Navegação por pasta** na ordem do Explorer (`img2` antes de `img10`), com slides animados.
* **Zoom de 1% a 10.000%** no cursor (roda, pinça ou `+` `-`); a partir de 400% os pixels aparecem como quadrados nítidos.
  Arrastar move a imagem em qualquer zoom; duplo clique alterna ajustar e 100%. Respeita "reduzir movimento" do sistema.
* **Redução nítida:** fotos exibidas muito menores que seus pixels são reamostradas com Lanczos em Rust.
* **Apresentação de slides** (`S` / `F5`): tela cheia, 4 s por imagem e 1 s de cross-fade por padrão, em loop.
* **Girar a visualização** (`R` / `Shift+R`) e tamanho em pixels ao lado do nome e no título da janela.
* **Muitos formatos:** JPEG (inclui JIF/JFI/PJPEG), PNG/APNG, GIF, WebP, BMP/DIB, AVIF/AVIFS, ICO/CUR, **SVG** (vetor, nítido em
  qualquer zoom), **JPEG XL** e **JPEG 2000** (JP2, J2K, J2C, JPC; decodificadores em Rust puro), TIFF, TGA (+ VDA, ICB, VST), PSD,
  Netpbm (PBM/PGM/PPM/PNM/PAM), Radiance HDR e OpenEXR (com tone-mapping para sRGB), DDS (DXT, BC4, BC5, BC7 e cabeçalho DX10; só a primeira imagem; BC6H não é suportado), KTX/KTX2 (BC1–BC5, BC7 e RGBA8 sem supercompressão; grupo `ktx` opt-in), QOI, farbfeld, bitmaps clássicos (PCX, SGI/IRIS/BW, XBM/BM, XPM, WBMP, OTB), ICNS, OpenRaster/Krita (ORA, KRA: imagem mesclada), JPEG XR (JXR, WDP, HDP, WMP), Sun Raster (RAS, SUN), FITS (FITS, FIT, FTS: cinza esticado entre os percentis 0,5 e 99,5), DPX (8, 10 e 16 bits, sem curva de transferência), JBIG2 (JB2, JBIG2), CALS, WMF/EMF (vetor, desenhado pelo Windows sobre fundo branco, no mínimo 1024 px), MNG (primeiro quadro) e JNG, DjVu (DJVU, DJV: primeira página, camadas IW44/JB2/G4 compostas; fora do registro padrão, grupo `djvu` opt-in), XWD, cursor animado do Windows (ANI: primeiro quadro; grupo `ani` opt-in, fora do registro padrão porque o Windows já o trata), IFF/ILBM do Amiga (IFF, LBM, ILBM: PBM, até 8 planos, EHB, HAM6/HAM8 e 24 bits), PICT (PCT, PICT: primeiro bitmap, 1 a 32 bits; comandos de desenho são ignorados), BLP (texturas da Blizzard: BLP1 com paleta e BLP2 com paleta, DXT1/3/5 ou BGRA; o primeiro mip; BLP1 com JPEG não é suportado), DCX (primeira página), GBR (pincel do GIMP; grupo `gbr` opt-in) e FLI/FLC (Autodesk Animator: primeiro quadro; grupo `fli` opt-in), JPEG-LS (JLS: sem perdas e quase sem perdas, 2 a 16 bits, cinza ou RGB; sem subamostragem nem tabelas de mapeamento), XCF (GIMP: composição das camadas visíveis no modo normal, com opacidade e máscara; 8 bits; fora do registro padrão, grupo `xcf` opt-in), DICOM (sem compressão, primeiro quadro, com janela e inversão MONOCHROME1; fica fora do registro padrão como visualizador, só entra se você escolher o grupo `dicom`) e PSB (Photoshop grande: só a imagem mesclada, cinza ou RGB), MPO/JPS (estéreo, primeiro quadro), RGBE/XYZE e JPF/JPX e HEIC/HEIF (HEIC, HEIF, HIF; via codecs do Windows, o HEIC pede as extensões HEIF e HEVC da Microsoft Store) e o JPEG
  embutido de 30 tipos de RAW (DNG, CR2, CR3, CRW, NEF, NRW, ARW, SRF, SR2, ORF, RW2, RAF, PEF, SRW, X3F, 3FR, FFF,
  IIQ, MEF, MOS, MRW, DCR, KDC, ERF, RWL, RAW, ARQ, GPR, ORI, K25). A orientação EXIF é aplicada.
* **Keep ready** (configuração, desligado por padrão): fechar a janela estaciona o Vislo na bandeja em vez de sair;
  *Start ready when I sign in* cria uma entrada Run por usuário (`vislo.exe --background`).
* **Galeria** (`G`): todas as imagens da pasta numa grade; o tamanho das miniaturas (controle deslizante, `Ctrl`+roda ou
  `+` `-`) e o recorte quadrado ou proporção original são ajustáveis e lembrados. Setas, `Home`/`End`, `PgUp`/`PgDn` e
  `Enter` navegam; as miniaturas carregam sob demanda, então pastas enormes continuam leves.
* **Menu do botão direito** (na galeria, vale para a miniatura clicada): copiar, abrir, mostrar na pasta, abrir com, **definir como papel de parede**, **definir como
  tela de bloqueio**, **imprimir** (`Ctrl+P`, diálogo de impressão do sistema, qualquer formato) e **compartilhar**
  (painel de compartilhamento do Windows). Formatos que o Windows não lê (WebP, HEIC, PSD…) são convertidos para PNG antes.
* **Sempre sincronizado:** arquivos criados ou apagados no Explorer aparecem quando a janela recupera o foco;
  apagar a imagem exibida abre a vizinha.
* **Decodificação robusta:** imagens enormes ou corrompidas são recusadas com mensagem, sem derrubar o app.
* **Visualizador padrão:** registra-se para os tipos de imagem que você marcar.
* **Leitor de tela:** a foto tem nome, a troca de foto é anunciada com a posição na pasta (menos na apresentação de
  slides) e os botões da barra dizem se estão ligados.
* **Painel de configurações** (ícone de engrenagem): roda, tela cheia ao iniciar, controles que somem, fundo
  (escuro / preto / transparente), redução nítida, prévia instantânea, filmstrip 3D, prévia ao passar o mouse,
  tempos e ordem (sequencial ou aleatória) da apresentação, modo bandeja e atualizações. Salvo na pasta de configuração do app.

## Tour

<table>
<tr>
<td width="50%"><img src="assets/screenshots/filmstrip.png" alt="Filmstrip 3D abaixo da imagem" /><br/><b>Filmstrip 3D</b> (<kbd>T</kbd>) &ndash; miniaturas geradas em Rust, em cache no disco, com animação contínua e prévia ampliada ao passar o mouse.</td>
<td width="50%"><img src="assets/screenshots/zoom.png" alt="Imagem ampliada com tooltip de porcentagem" /><br/><b>Zoom 1% &rarr; 10.000%</b> &ndash; roda, pinça ou <kbd>+</kbd> <kbd>-</kbd> no cursor; pixels nítidos a partir de 400%.</td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/info.png" alt="Painel de informações agrupado em arquivo, imagem, câmera, exposição, autoria e local" /><br/><b>Painel de informações</b> (<kbd>I</kbd>) &ndash; agrupado em arquivo (formato, criação, modificação), imagem (dimensões, proporção, cor, resolução, espaço de cor), câmera, exposição (programa, medição, balanço de branco, flash), autoria e local (GPS, altitude, direção). Traduzido para o idioma escolhido; um clique no valor o copia.</td>
<td width="50%"><img src="assets/screenshots/menu.png" alt="Menu de contexto" /><br/><b>Menu do botão direito</b> &ndash; copiar, abrir, mostrar na pasta, abrir com, papel de parede, tela de bloqueio, imprimir, compartilhar, apresentação e mais.</td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/update.png" alt="Painel de configurações e o banner de atualização" /><br/><b>Configurações e atualizações</b> &ndash; um banner oferece novas versões; um clique baixa, verifica e reinicia.</td>
<td width="50%"><img src="assets/screenshots/empty.png" alt="Estado vazio com botão de abrir" /><br/><b>Solte um arquivo</b> em qualquer lugar, aperte <kbd>O</kbd> ou torne o Vislo o visualizador padrão.</td>
</tr>
<tr>
<td colspan="2"><img src="assets/screenshots/gallery.png" alt="Galeria com todas as imagens da pasta em grade" /><br/><b>Galeria</b> (<kbd>G</kbd>) &ndash; a pasta inteira em grade, com tamanho e recorte das miniaturas ajustáveis.</td>
</tr>
<tr>
<td colspan="2"><img src="assets/screenshots/formats.png" alt="Configurações: grupos de formato para o visualizador padrão, incluindo SVG, JPEG XL e JPEG 2000" /><br/><b>Visualizador padrão por grupo de formato</b> &ndash; marque só o que o Vislo deve abrir (JPEG, PNG, SVG, JPEG XL, JPEG 2000, RAW, ...).</td>
</tr>
</table>

As telas acima são renderizadas a partir do frontend real rodando contra um backend Tauri simulado e fotos desenhadas
proceduralmente (`scripts/screenshots/`), então são reproduzíveis e não usam imagens de terceiros.

## Instalação

1. Baixe **`Vislo_<versão>_x64-setup.exe`** da [última release](https://github.com/juninmd/vislo/releases/latest)
   (ou o `-portable.exe`, se preferir sem instalador) e execute. Não exige administrador.
2. Clique em *Set as default image viewer* na tela vazia ou no painel de configurações. O Windows pede que você confirme
   em *Configurações &rarr; Aplicativos padrão* (ele não deixa apps assumirem padrões silenciosamente).

Plataforma suportada: Windows x64 com WebView2.

> [!WARNING]
> O instalador não é assinado digitalmente (o workflow de release não assina binários), então o Windows pode mostrar
> um aviso de editor desconhecido antes de executar.

### Verificar o download

Cada release traz um `SHA256SUMS.txt` com a soma SHA-256 de cada arquivo. Antes de executar o instalador, confira-o no
PowerShell, na pasta em que baixou os arquivos:

```powershell
Get-FileHash .\Vislo_<versão>_x64-setup.exe -Algorithm SHA256
```

Saída real para a v0.5.4:

```
Algorithm : SHA256
Hash      : D57BE8DBE813AB3EB9C2FC63C852D315CC25C8F19B9C428B5751A2644FA0D487
```

O `Hash` tem de ser igual ao da linha `<hash> *Vislo_<versão>_x64-setup.exe` do `SHA256SUMS.txt` (maiúsculas e minúsculas
não importam). Para comparar sem copiar nada:

```powershell
$esperado = (Select-String -Path SHA256SUMS.txt -Pattern 'x64-setup.exe').Line.Split(' ')[0]
(Get-FileHash .\Vislo_<versão>_x64-setup.exe -Algorithm SHA256).Hash -eq $esperado   # True: o arquivo é o publicado
```

### Aviso do SmartScreen

Como o instalador não é assinado, o SmartScreen do Windows pode bloquear a execução com a mensagem
*O Windows protegeu o computador*. Depois de conferir o hash, clique em *Mais informações* e em *Executar mesmo assim*.

### Desinstalar

Em *Configurações &rarr; Aplicativos &rarr; Aplicativos instalados* (ou *Aplicativos e recursos*, em versões antigas do
Windows), escolha **Vislo** e clique em *Desinstalar*. A versão portátil não instala nada: basta apagar o `.exe`.

## Uso

Abrir uma imagem (a pasta dela vira o álbum). Caminhos relativos também funcionam, inclusive numa segunda execução
com o app já aberto: são resolvidos na pasta de quem executou.

```sh
vislo.exe "C:\fotos\ferias\praia.jpg"
vislo.exe ..\ferias\praia.jpg
```

Ajuda e versão saem no terminal de quem chamou (`src-tauri/src/cli.rs`). Saída real do build de desenvolvimento:

```text
$ vislo.exe --version
vislo 0.5.4

$ vislo.exe --help
Vislo: fast image viewer.

Usage:
  vislo [FILE]                            open FILE; its folder becomes the album
  vislo --background                      start parked in the tray (needs Keep ready)
  vislo --register-associations [GROUPS]  make Vislo the default for GROUPS
  vislo --unregister-associations         remove that registration
  vislo --help, -h                        show this help
  vislo --version, -V                     show the version

Groups (comma-separated, default all): jpeg, png, gif, bmp, tiff, tga, webp, avif, ico, svg, jxl, jp2, psd, layered, heic, jxr, sun, fits, dpx, fax, metafile, mng, xwd, jls, djvu, pict, iff, ani, blp, dcx, gbr, fli, ktx, dicom, xcf, pnm, hdr, other, legacy, raw

Exit codes: 0 success, 1 failure, 2 bad usage.
```

Registrar o Vislo como visualizador padrão por grupos de formato, sem abrir a janela principal, e desfazer depois.
Alteram só o registro por usuário (`HKCU`); a saída de sucesso não foi executada, para não alterar o registro desta máquina:

```sh
vislo.exe --register-associations jpeg,png,raw
vislo.exe --unregister-associations
```

Os comandos retornam código `0` em sucesso, `1` em falha e `2` em uso incorreto: grupo desconhecido ou opção que começa com
`--` e não existe. Nesses casos a mensagem e a lista de grupos válidos vão para stderr, e nada é alterado. Ao registrar, o Windows
abre *Configurações &rarr; Aplicativos padrão* para você confirmar. *Abrir com &rarr; Vislo*
funciona em qualquer imagem. Para iniciar já estacionado na bandeja (só vale com *Keep ready* ligado; senão o processo encerra):

```sh
vislo.exe --background
```

Uma segunda execução com outro arquivo não abre outra janela: o caminho é encaminhado à instância em execução
(`tauri-plugin-single-instance`).

Como o app é gráfico, o terminal real do projeto é o de desenvolvimento. Exemplo verificado, o validador de commits
(o log completo, com `npm test`, está em [`assets/terminal.txt`](assets/terminal.txt)):

```text
$ node scripts/check-commits.mjs --message "docs: update README and AGENTS.md"
✓ 1 commit message(s) follow Conventional Commits

$ npm test
 Test Files  31 passed (31)
      Tests  229 passed (229)
```

## Arquitetura

```mermaid
flowchart LR
    subgraph Web["Frontend (src/, TypeScript + Vite)"]
        main["main.ts"] --> i18n["i18n/: 14 idiomas"]
        main --> viewer["viewer.ts, zoom.ts, slide.ts, anim.ts"]
        main --> filmstrip["filmstrip.ts"]
        main --> gallery["gallery.ts"]
        main --> panel["settings-panel.ts, info.ts, info-rows.ts"]
        main --> upd["update.ts"]
        viewer --> api["api.ts"]
        filmstrip --> api
        gallery --> api
        panel --> api
        upd --> api
    end
    subgraph Core["Core Rust (src-tauri/vislo-core/src/)"]
        decode["decode.rs, raw.rs, resize.rs"] --> codecs["codecs.rs: JPEG XL, JPEG 2000, SVG"]
        decode --> jpegs["jpeg_scaled.rs: JPEG em 1/2, 1/4, 1/8"]
        meta["exif_info.rs, metadata.rs: painel de informações"]
        thumbs["thumbs.rs: cache de miniaturas"]
    end
    subgraph Backend["Backend Rust (src-tauri/src/)"]
        lib["lib.rs: comandos IPC"] --> album["album.rs: pasta e ordenação"]
        lib --> settings["settings.rs: settings.json"]
        lib --> assoc["assoc.rs: associações HKCU"]
        lib --> update["update/: releases e SHA256"]
        scheme["scheme.rs: rotas vislo:// (/o, /c, /t, /v, /f)"] --> paths["paths.rs: Allowed::resolve"]
        scheme --> pool["pool.rs: workers LIFO"]
        pool --> decode
        lib --> meta
        pool --> thumbs
        splash["splash/: primeira tela nativa"]
    end
    api -- "invoke (IPC)" --> lib
    filmstrip -- "vislo://" --> scheme
    viewer -- "vislo://" --> scheme
    paths --> disk[("Pasta da imagem")]
    update -- "HTTPS" --> gh[("GitHub Releases")]
```

### Idiomas

Os textos ficam em `src/i18n/`: `en.ts` é a fonte de verdade e cada idioma é um módulo carregado só quando escolhido (o inglês
não carrega nada extra). Para adicionar um idioma: copie `en.ts` para `<código>.ts`, traduza, inclua o código em `LOCALES`
(`core.ts`), no `loaders` (`index.ts`) e em `LANGUAGES` (`settings.rs`); o teste `i18n.test.ts` falha se faltar uma chave ou
um `{placeholder}`. Mensagens de erro do backend Rust e o menu da bandeja continuam em inglês.

<table>
<tr>
<td width="33%"><img src="assets/screenshots/lang-ja.png" alt="Interface em japonês" /><br/><b>日本語</b></td>
<td width="33%"><img src="assets/screenshots/lang-de.png" alt="Interface em alemão" /><br/><b>Deutsch</b></td>
<td width="33%"><img src="assets/screenshots/lang-ru.png" alt="Interface em russo" /><br/><b>Русский</b></td>
</tr>
</table>

## Atualização automática

O Vislo se atualiza a partir das releases deste repositório:

```
início / a cada 6 h ──► GET releases/latest ──► tag mais nova? ──► banner "Vislo <nova versão> is available"
                                                                          │ Update & restart
   novo Vislo inicia ◄── instalação silenciosa ◄── SHA256 confere? ◄── baixa Vislo_<versão>_x64-setup.exe
```

* A verificação roda alguns segundos depois da primeira imagem aparecer, então nunca atrasa a abertura. Dá para
  desligar em *Settings &rarr; Updates*; *Check for updates* verifica sob demanda.
* O instalador é baixado por HTTPS apenas deste repositório e comparado com o `SHA256SUMS.txt` da release; se não
  bater, é descartado.
* O download mostra o progresso e pode ser cancelado. Uma conexão sem dados por 30 s é tratada como falha; enquanto os
  dados continuam chegando, o download não é cortado por um prazo curto (há um teto de 1 h para o corpo).
* O instalador fica numa pasta própria em `%LOCALAPPDATA%\Vislo\updates`, apagada após a instalação ou se o download
  falhar; pastas com mais de 24 h são removidas ao iniciar o Vislo.
* Cópias portáteis não conseguem se substituir, então o banner oferece o botão *Download* para a página da release.

### Todo commit em `main` vira uma release

O `.github/workflows/release.yml` transforma cada push em `main` numa release, sem passos manuais:

1. O CI roda (testes, build, clippy) em paralelo com os passos 2 e 3; nada é publicado se ele falhar.
2. A próxima versão é calculada pelos [commits semânticos](AGENTS.md) desde a **maior** tag `vX.Y.Z` já incluída em
   `main` (não a mais próxima no histórico, que pode ser menor)
   (`feat` &rarr; minor, `fix` e demais &rarr; patch, `!` / `BREAKING CHANGE` &rarr; major).
3. O instalador e o exe portátil são construídos e o `SHA256SUMS.txt` é escrito.
4. `chore(release): vX.Y.Z` é commitado, tagueado `vX.Y.Z` e uma release do GitHub é publicada com notas por tipo.
5. As cópias em execução veem a release e oferecem a atualização.

As releases são serializadas (um push novo espera a anterior terminar); se a release anterior já incluiu o commit do run
que estava na fila, ele não publica nada e termina verde. Se o commit de versão não puder ser
enviado a `main` (conflito ou branch protegida), a tag e a release saem no commit que foi construído e o job avisa.

#### Conferir uma release

```sh
gh release view --json tagName,assets -q '.tagName, (.assets[].name)'   # Vislo_<v>_x64-setup.exe, ..-portable.exe, SHA256SUMS.txt
curl -fsSLO https://github.com/juninmd/vislo/releases/latest/download/SHA256SUMS.txt
curl -fsSLO https://github.com/juninmd/vislo/releases/latest/download/Vislo_<versão>_x64-setup.exe
sha256sum -c --ignore-missing SHA256SUMS.txt        # o mesmo teste que o app faz antes de instalar
node scripts/release.mjs plan                       # a versão que o próximo push em main publicaria
```

## Atalhos de teclado e mouse

| Entrada | Ação |
|---|---|
| Roda, pinça | zoom no cursor, de **1%** a **10.000%** dos pixels da imagem |
| `+` `-`, `↑` `↓` | zoom em passos de 15%; tecla segurada para no ajuste e em 100% |
| `Shift` + roda, deslize horizontal | imagem anterior / próxima (a roda pode navegar nas configurações; `Ctrl` + roda sempre dá zoom) |
| `←` `→`, `PageUp` `PageDown`, `Space`, `Backspace`, setas na tela | imagem anterior / próxima |
| `Ctrl` + `←` `→` | pula 10 imagens |
| `J` / `K` | imagem anterior / próxima |
| `Home` / `End` | primeira / última imagem |
| Duplo clique, `1` | alterna ajustar ↔ pixels reais (100%) |
| `0` | ajustar à janela |
| Arrastar | move a imagem em qualquer zoom |
| Arrastar / duplo clique na barra superior | mover a janela / maximizar ↔ janela |
| `Ctrl+C` | copia a imagem para a área de transferência (AVIF e SVG pela página; imagens acima de 8192 px de lado ou 256 MiB de RGBA são reduzidas antes) |
| `O`, `Ctrl+O` | abrir uma imagem (diálogo de arquivo) |
| Botão direito | menu: copiar, abrir, mostrar na pasta, abrir com, papel de parede, tela de bloqueio, imprimir, compartilhar, info, apresentação, … |
| `R` / `Shift+R` | gira a visualização no sentido horário / anti-horário |
| `T` | filmstrip |
| `G` | galeria (grade com todas as imagens da pasta) |
| `Ctrl+P` | imprimir |
| `I` | painel de informações |
| `S` / `F5` | apresentação de slides |
| `F` / `F11` | tela cheia (a barra sem moldura tem um único botão maximizar/restaurar, que também sai da tela cheia) |
| `?` / `F1` | lista de atalhos dentro do app |
| `Esc` | para a apresentação, fecha painéis, sai da tela cheia e, por fim, fecha (um passo por toque; segurar não encadeia) |

## Por que é rápido

* As imagens carregam direto do disco pelo protocolo `vislo://` (rota `/o`, o arquivo original), sem base64 via IPC.
* A decodificação ocorre fora da thread principal (`img.decode()`); as próximas 4 e as 2 anteriores ficam decodificadas,
  com viés para a direção do movimento.
* A prévia embutida do próximo e do anterior é preparada junto com a foto atual: um passo mostra a prévia na hora, sem
  esperar o decodificador, e a prévia que falta já é pedida enquanto a foto inteira ainda tem 70 ms de vantagem.
* Miniaturas e prévias de JPEG grandes são decodificadas já reduzidas (1/2, 1/4 ou 1/8 no domínio da DCT) quando a
  redução é de 4× ou mais, e o redimensionamento reaproveita o buffer em vez de copiar a imagem inteira.
* Miniaturas, prévias e conversões saem por um codificador JPEG com SIMD (`jpeg-encoder`), cerca de 2× mais rápido que o
  anterior com o mesmo tamanho e a mesma fidelidade, e sem cópia extra da imagem antes de codificar.
* HDR/EXR viram 8 bits por tabela, sem `powf` por pixel; PSD e TIFF com alfa todo opaco vão como JPEG, não PNG.
* As fotos decodificadas em memória têm um teto de 1,5 GiB: com fotos gigantes, os vizinhos mais distantes saem primeiro.
* A navegação é "o último vence": segurar uma seta nunca enfileira trabalho obsoleto.
* Miniaturas, prévias e conversões de formato rodam num pequeno pool de workers LIFO, então a imagem que você está
  vendo sempre é atendida antes do backlog.

Comparação com outros visualizadores e as medições por trás dessas escolhas: [BENCHMARK.md](BENCHMARK.md).

## Configuração

As preferências ficam em `settings.json`, na pasta de configuração do app (`app_config_dir` do Tauri), e são editadas
pelo painel de configurações (ícone de engrenagem), inclusive o idioma (`language`: `auto` ou um código como `pt-BR`).
O app não lê variáveis de ambiente.

## Desenvolvimento

Requer Node 20.19+ ou 22.12+ (o CI usa Node 22), Rust stable e os
[pré-requisitos do Tauri](https://tauri.app/start/prerequisites/) para Windows (WebView2, MSVC build tools).

```sh
npm install                                     # também instala o hook commit-msg (commits semânticos)
npm test                                        # testes unitários do frontend e das ferramentas de release (vitest)
npm run build                                   # tsc --noEmit + vite build
pwsh scripts/ci-local.ps1                       # tudo o que o pipeline de CI roda
cargo test --workspace --manifest-path src-tauri/Cargo.toml # testes do backend
cargo clippy --workspace --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo test --workspace --manifest-path src-tauri/Cargo.toml --profile devrel bench_ -- --ignored --nocapture   # benchmark de decodificação (ver BENCHMARK.md)
npm run tauri dev                               # frontend com hot reload, estado vazio (solte um arquivo)
npm run tauri build                             # instalador NSIS com associações de arquivo de imagem
npm run screenshots                             # regenera assets/screenshots (Chromium headless, backend simulado)
npm run perf:ui                                 # mede layouts, recálculos de estilo e quadros lentos num cenário fixo de UI
npm run perf:motion                             # mede o início do app, o atraso de cada passo e o ritmo dos quadros
npm run perf:pixels                             # mede se a troca de fotos deixa o fundo aparecer (pixels, não opinião)
npm run icons                                   # regenera icon.ico e os PNGs de src-tauri/icons a partir de app-icon*.svg
npm run check:commits                           # valida os commits de origin/main..HEAD
cargo build --profile devrel --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml  # build otimizado rápido (sem LTO) para trabalho de desempenho
.\src-tauri\target\release\vislo.exe "C:\caminho\para\imagem.jpg"
```

Fotos para teste manual (EXIF, rotacionadas, PSD, RAW) podem ser geradas com
`VISLO_FIXTURES=<dir> cargo test --workspace --manifest-path src-tauri/Cargo.toml write_fixtures -- --ignored`.

O app não lê variáveis de ambiente para configuração; `VISLO_FIXTURES` só é usada por esse teste.

## Gates de CI

| Workflow | Quando | O que checa |
|---|---|---|
| `ci.yml` (`ci`) | pull request, manual e chamado pelo release | job `commits`: título do PR e cada commit seguem Conventional Commits; job `check` (Windows): `npm ci`, `npm test`, `npm run build`, `cargo test`, `cargo clippy -D warnings`; job `audit` (Ubuntu): `cargo audit` no `Cargo.lock` (reprova vulnerabilidade conhecida; avisos de manutenção não reprovam) e `npm audit --omit=dev --audit-level=high`; job `actionlint` (Ubuntu): lint dos workflows |
| `release.yml` (`release`) | push em `main` | roda o `ci`, calcula a versão, constrói instalador e exe portátil, escreve `SHA256SUMS.txt`, commita `chore(release)`, tagueia e publica a release |
| `validate.yml` (`Validate`) | pull request e push em `main` | validação reutilizável de `juninmd/base-actions` (`reusable-validate.yml@main`) |
| `security.yml` (`Security Scan`) | push em `main`, manual e semanal (domingo 00:00 UTC) | varredura de segurança reutilizável de `juninmd/base-actions` (`reusable-security-scan.yml@main`) |
| `sast.yml` (`SAST`) | push em `main`/`master` e manual | análise estática reutilizável de `juninmd/base-actions` (`reusable-sast.yml@main`, `fail-semgrep: false`) |
| `comments-scan.yml` (`Comments Scan`) | comentários, issues, reviews e comentários de review (criação/edição), e manual | varredura reutilizável de segredos em issues, PRs, reviews e comentários de `juninmd/base-actions` (`reusable-comments-scan.yml@main`); sem agendamento próprio, só eventos e `workflow_dispatch` |
| `bench.yml` (`bench`) | pull request que mexe em `bench.rs` ou no workflow, e manual | benchmarks informativos no `windows-latest`; publica os tempos no resumo e nunca reprova o build |

Os guardrails de CI e segurança vêm dos reusable workflows de `juninmd/base-actions@main`: `validate` (build, testes,
lint e auditoria em PR/push), `security` (segredos no histórico git), `sast` (TruffleHog, Trivy, Semgrep e zizmor no
filesystem atual) e `comments-scan` (segredos em issues, PRs, reviews e comentários). O release é próprio deste
repositório (`release.yml`), com versão derivada de Conventional Commits — não há Release Drafter. Os workflows declaram
`permissions` mínimas no topo, usam `concurrency` nos fluxos de PR e definem `timeout-minutes` nos jobs; o único `cron`
é a varredura semanal de segurança já existente.

As actions de terceiros estão fixadas por SHA de commit, com a versão em comentário; os SHAs são atualizados à mão
(o Dependabot está desativado neste repositório). As chamadas a `juninmd/base-actions` usam `@main`. Os jobs têm
`timeout-minutes`, exceto os que chamam workflows reutilizáveis, onde o GitHub não aceita o campo e o limite vem do
workflow chamado.

## Contribuindo

Mensagens de commit e títulos de PR devem seguir [Conventional Commits](https://www.conventionalcommits.org): o hook, o
CI e o planejador de release dependem disso. As regras, as regras de release e as convenções de código estão em
[AGENTS.md](AGENTS.md).

## Segurança

* Todas as rotas do `vislo://` (`/o`, `/c`, `/t`, `/v`, `/f`) passam por `Allowed::resolve`: o caminho é canonicalizado, tem
  de ser um arquivo de imagem suportado e a **pasta exata** dele precisa ter sido aberta no app (sem recursão). Caminhos
  fora disso, path traversal e arquivos que não são imagem recebem 403.
* O protocolo de assets do Tauri está desligado e fora da CSP; um teste em `album.rs` impede que volte.
* CSP estrita; só as permissões de tamanho da janela, tela cheia, título e fechar são concedidas ao webview.
* As alterações de registro para associações de arquivo são apenas por usuário (`HKCU`).
* As atualizações vêm apenas das releases do GitHub deste repositório, por HTTPS, e o instalador é conferido contra o
  `SHA256SUMS.txt` da release antes de ser executado.

## Limitações conhecidas

* O alvo principal é Windows x64 com WebView2. Cada release também publica um pacote Linux x64 (`.AppImage` e `.deb`) e
  uma imagem macOS universal (`.dmg`, Apple silicon e Intel). Esses pacotes ainda não são assinados (o macOS pede
  confirmação na primeira abertura), não têm atualização embutida (o Vislo aponta para a página de releases) e os
  recursos que dependem do Windows (papel de parede, impressão, compartilhar, associações, bandeja) ficam de fora.
* Não edita, não organiza biblioteca e não importa: o escopo é ver a imagem.
* Arquivos RAW são exibidos pelo JPEG de prévia embutido no arquivo, não pela revelação do sensor.
* Imagens enormes ou corrompidas são recusadas com mensagem. JPEG XL e JPEG 2000 mostram o primeiro quadro e são lidos por
  completo na memória (limite de 150 milhões de pixels). HEIC/HEIF e JPEG XR dependem dos codecs do Windows: o HEIC só abre com as extensões HEIF e HEVC da Microsoft Store instaladas (um decoder próprio fica de fora por licença e custo de build, ver #32).
* SVG pequeno é ampliado para ao menos 1024 px no maior lado; o zoom reutiliza o raster do tamanho ajustado, então zooms muito
  grandes em SVG podem ficar suaves.
* Cópias portáteis não se atualizam sozinhas; o banner leva à página da release.
* O instalador não é assinado (ver [Instalação](#instalação)).

## Licença

Distribuído sob a licença [MIT](LICENSE). Copyright (c) 2026 Antonio Carlos.

O codificador JPEG (`jpeg-encoder`) é baseado em parte no trabalho do Independent JPEG Group.
