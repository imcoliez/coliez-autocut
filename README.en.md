<p align="center">
  <a href="https://github.com/imcoliez/coliez-studio/releases/latest"><img src="docs/img/banner.png" alt="Coliez Studio: a free extension for Premiere Pro"></a>
</p>

<p align="center">
  <a href="README.md">Türkçe</a> · <b>English</b>
</p>

<h3 align="center">Turn a raw recording into a YouTube video without leaving Premiere Pro.</h3>

<p align="center">
  Cuts, subtitles, censoring, Shorts, thumbnails and narration in your own voice, in one panel.<br>
  Free. No account, no subscription, no API key. Your video never leaves your computer.
</p>

<p align="center">
  <a href="https://github.com/imcoliez/coliez-studio/releases/latest/download/ColiezStudioKurulum.exe"><img src="https://img.shields.io/badge/Coliez%20Studio-Download%20for%20Windows-2F6BE6?style=for-the-badge" alt="Download Coliez Studio for Windows" height="44"></a>
</p>

<p align="center">
  <a href="https://donate.bynogame.com/imcoliez"><img src="installer/icons/bynogame.png" height="20" align="absmiddle" alt=""> <b>ByNoGame</b></a> &nbsp;&nbsp;
  <a href="https://www.youtube.com/@imcoliez"><img src="installer/icons/youtube.png" height="20" align="absmiddle" alt=""> <b>YouTube</b></a> &nbsp;&nbsp;
  <a href="https://discord.gg/eXbFM9CPW8"><img src="installer/icons/discord.png" height="20" align="absmiddle" alt=""> <b>Discord</b></a> &nbsp;&nbsp;
  <a href="https://instagram.com/imcoliez"><img src="installer/icons/instagram.png" height="20" align="absmiddle" alt=""> <b>Instagram</b></a>
</p>

---

## What it does

Put your video on the timeline, choose the steps you want and press **Do everything**. Each step also works on its own.

- **Cuts:** removes silences and, if you want, filler sounds. It recognizes the words first, so quiet words and sentence endings are kept.
- **Subtitles:** word-timed Turkish and English subtitles in seven styles, with SRT export and a correction dictionary.
- **Censoring:** lowers the audio only for the swear word and adds a duck sound.
- **Zoom, fades and teaser:** short zooms on loud moments, a fade at the start and end, and a teaser made from several funny moments.
- **Shorts:** finds and scores the best moments and exports vertical, subtitled MP4 files with editable covers.
- **Thumbnails:** picks a sharp frame, finds the game's logo and writes a short text about the moment. Everything can be edited.
- **Your voice:** trains a local voice model on your own recordings, then reads an intro story, the whole video or any text you type. Story writing and narration are made for Turkish.
- **Publishing details:** titles, description, chapters and tags that follow your channel's own style and episode numbers.

<p align="center">
  <img src="docs/img/ornek-ciktilar.jpg" alt="Two automatic YouTube thumbnails, a Shorts cover and a subtitled Shorts frame">
</p>

<p align="center"><sub>Made by Coliez Studio from a Warband recording, with no manual edits.</sub></p>

The interface is available in English and Turkish and follows Premiere's language.

## Install

1. Download and open **[ColiezStudioKurulum.exe](https://github.com/imcoliez/coliez-studio/releases/latest/download/ColiezStudioKurulum.exe)**. It opens in English unless Windows is in Turkish.
2. Press **Install**. It detects your graphics card, downloads everything it needs and tests it.
3. In Premiere Pro, open **Window > Extensions > Coliez Studio**.

If Windows shows "Windows protected your PC", choose *More info > Run anyway*. The warning appears because I don't use a paid developer certificate. You can check the file against `SHA256SUMS.txt` on the release page.

| | |
|---|---|
| **System** | Windows 10 or 11 (64-bit) |
| **Premiere Pro** | 2020 (14.0) or later. Tested on 2025 |
| **Memory** | 8 GB for cuts and subtitles, 16 GB for voice and story |
| **Graphics card** | AMD (ROCm) and NVIDIA (CUDA) are accelerated. Without one it runs on the CPU, and voice features become much slower |
| **Disk and download** | Depends on your card. On an RX 7600: 12.8 GB to download, about 26 GB of free space. The installer shows the exact numbers first |

macOS, Premiere Elements and Premiere Rush are not supported.

## Privacy and security

- **Your video, voice and text are never sent anywhere.** Speech recognition, the language model and the voice model run on your computer. There is no tracking.
- **The internet is only used** for installing, checking for updates, public channel information and game logos or summaries. After installation it also works offline.
- **Updates are signed.** An update with a bad signature, or an older version, is not installed.
- **Downloads are pinned and verified with SHA256**, and come from this repository's own backup; the official source is only the fallback.

## Uninstall

Close Premiere and delete these two folders:

- `%APPDATA%\Adobe\CEP\extensions\ColiezAutoCut`
- `%LOCALAPPDATA%\ColiezAutoCut` (models and your trained voice)

## License

Coliez Studio is [MIT licensed](LICENSE). It was formerly called Coliez AutoCut. The open-source projects it uses keep their own licenses; they are listed in the [Turkish README](README.md#geliştiriciler-ve-lisans). The [developer guide](docs/GELISTIRICI.md) is in Turkish.

<sub>Coliez Studio is not affiliated with Adobe. Adobe and Premiere Pro are trademarks of Adobe Inc.</sub>
