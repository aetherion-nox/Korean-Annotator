# Korean Annotator · Korean Hanja and Loanword Annotation

[简体中文](README.md) · [繁體中文](README.zh-TW.md) · **English** · [日本語](README.ja.md) · [한국어](README.ko.md)

A **Korean Hanja annotator** for Chrome and Edge, built for reading Korean in context. It adds Hanja to Sino-Korean words (경제 → 經濟) and shows original loanword spellings (커피 → coffee). Useful for Korean language learning and mixed Hangul–Hanja reading (국한문혼용). The Web, EPUB, and SRT subtitle extensions install independently.

## How is it different from a pop-up dictionary?

Annotations appear in the text instead of in a pop-up you have to open for every word. Unlike a blanket Hangul-to-Hanja converter, it uses dictionary entries and context to choose readings. Sino-Korean annotation can run locally without an API, with optional model review for ambiguous cases.

## Choose an extension

- **[Web](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/web-v2.0.2)**: Choose separately how Hangul above Hanja and original spellings above loanwords appear: always, on hover or tap, or hidden.
- **[EPUB](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/epub-v2.0.0)**: Open a Korean EPUB, annotate its chapters, and export a new EPUB with the original chapter structure.
- **[SRT subtitles](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/srt-v2.0.0)**: Import an `.srt` file and export annotated subtitles. Keeps the original timing and non-Korean lines; optionally use a reference subtitle track to help disambiguate names.

## Install or upgrade

1. Download and extract the ZIP from the relevant release above.
2. In Chrome or Edge, open the Extensions page, enable Developer mode, and choose Load unpacked. Select the folder containing `manifest.json`.
3. When upgrading, back up and replace the files in the existing extension folder, then select Reload. Loading a different folder can change the extension ID, leaving your existing settings and dictionaries inaccessible from the new installation.

## Getting started

Import a dictionary in the extension settings. The Web release offers `hanja_dict.zip`; extract it and import the DB file. Local annotation does not require an API. If you turn on model review, selected text may be sent to the service you choose.

## Acknowledgments

Thanks to the Kiwi, Pyodide, and fflate projects, and to Korea’s National Institute of Korean Language for the Korean Basic Dictionary. Text data in the prebuilt dictionary is licensed under [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/).
