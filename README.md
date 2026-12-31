# Papelo

A small, cute document app for Android 8 and newer. Files stay on the phone: the app has no internet permission.

## Get the APK

**Easiest:** download the newest APK from [Releases](https://github.com/Kettydee/papelo/releases) and open it on your phone. It is an early test version, so try it on copies of your files first.

**In Android Studio:** run `npm install --ignore-scripts`, `node node_modules/esbuild/install.js` and `node build.mjs`, then open the `android` folder and choose Build > Build APK(s).

**Updating:** in Papelo, open Tools and tap "Check for updates". New versions install over the old one, because every release is signed with the same key. To hear about them, choose Watch > Custom > Releases on GitHub, or add this repo in the Obtainium app.

## What it handles

| Files | Read | Edit |
|---|---|---|
| docx, docm | page view | text, bold, italic, underline, headings |
| xlsx, xlsm, csv, tsv | grid | cells and formulas |
| xls, ods, xlsb | grid | saves as a new xlsx |
| pptx | slides | text on the slide |
| pdf | pages, passwords | highlight, draw, sign, add text |
| txt, md, json, html, code | yes | yes |
| zip | browse, open, extract | add and remove files |
| rar, 7z, tar, gz | browse, open, extract | no |
| doc, ppt, odt, odp, rtf | text only | as a Word copy |
| epub, images, audio, video | yes | no |

## Tools

- **Camera:** scan pages with edge detection, read text in English and Hindi, scan and make QR codes
- **PDF:** merge, arrange, turn, remove or split out pages, make smaller, photos to PDF, PDF to pictures, saved signature
- **Files:** every document on the phone, with search, sorting, folders, stars, rename, delete and share
- **While reading:** find text, go to page, print, share

Limits: existing words inside a PDF cannot be rewritten. Charts and SmartArt in slides show as a placeholder. Password-protected Office and zip files do not open. Formula results refresh in Excel or Sheets.

## Where things are

- `src/main.js`: home, opening, saving, themes
- `src/formats/`: one file per kind of document
- `src/tools/`: scanner, text reader, PDF pages, QR codes
- `src/app.css`: colours are at the top
- `android/`: the Android shell (`MainActivity.java`)
- `node build.mjs` after `npm install --ignore-scripts` and `node node_modules/esbuild/install.js` rebuilds the screens
- `test/`: sample file maker and browser tests, using the paths of the machine they were written on

## Credits

Idea, features and design direction by Kettydee. Most of the code was written by Claude, Anthropic's AI.
