# Jeopardy-style quiz template

**A free, no-signup quiz game in the style of the TV show «Jeopardy!» (Russian: «Своя игра») for family, friends and colleagues. The board runs on a TV, the buzzers are your phones.**

[**▶ Play**](https://474k474.github.io/SvoyaGameOfline/) · [Game editor](https://474k474.github.io/SvoyaGameOfline/editor.html) · [Build a game with an AI assistant](https://474k474.github.io/SvoyaGameOfline/prompt.html) · [Русский](README.md)

![Board on a TV](docs/img/tv-board.png)

| Question on the TV | Buzzer on a phone |
|---|---|
| ![Question](docs/img/tv-question.png) | <img src="docs/img/phone-buzz.png" width="240" alt="Buzzer"> |

> The interface of the game itself is currently in Russian. The format of the game file is language-neutral, so you can write your own questions in any language, but the buttons and rules text on screen are Russian for now. Translations are welcome (see Contributing below).
>
> Independent, unofficial project, not affiliated with the TV show or its rights holders.

## Features

- **Your own questions in minutes.** Fill in themes in the editor, or give a ready-made prompt to your AI assistant: it interviews you and returns a game file.
- **Phones as buzzers.** Players scan a QR code and hit a big red button. No app to install.
- **More than questions.** Cat in a bag, casino, all-in bet, steal, shield, double risk and a final round with bets.
- **Works offline.** Local mode runs on your home network with no internet and nothing stored anywhere.
- **Free.** A static website: no accounts, no servers, no ads. MIT license.

## How it works

1. The **host** opens `host.html` on a computer and loads a game file (or picks the built-in example).
2. A **TV or monitor** opens the `tv.html` link shown in the lobby and displays the board.
3. **Players** scan the QR code on their phones, enter a name and hit the button.
4. The host judges every answer (right/wrong), so answers are accepted by meaning, not exact text.

The game logic runs in the host's browser. Devices connect directly (WebRTC through the free public PeerJS broker, which only helps them find each other), or through a tiny local relay server when you play without internet. Questions, answers and scores are never sent to any server and nothing is stored.

## Two connection modes

- **Online (GitHub Pages):** nothing to install, everyone needs internet. Latency depends on your network.
- **Local, no internet:** download the repo, install [Node.js](https://nodejs.org), run `start-local.bat` (or `npm install && npm start`). Phones join over the same Wi-Fi. Lowest latency, most reliable at home.

## Make your own game

- **Editor:** `editor.html` has forms for tours, themes, questions, pictures and the final. Download the result as JSON.
- **With AI:** open `prompt.html`, copy the prompt into your AI assistant, answer its questions and save the JSON it produces.
- **By hand:** the file format is documented in [docs/prompt.md](docs/prompt.md) (in Russian) and shown in [examples/sample.json](examples/sample.json).

Question types: regular, cat in a bag (`cat`), modifier (`mod`: swap, shield, steal, double), casino (`casino`), all-in bet (`bet`), plus a final with strike-out options and number bets.

Full documentation (in Russian): [README.md](README.md).

## Contributing

Issues and pull requests are welcome: translations of the interface, new question types, bug reports from real games. Run `npm test` before sending a change.

## License

MIT, see [LICENSE](LICENSE).
