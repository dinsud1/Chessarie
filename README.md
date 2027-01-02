# Chesserie

A free chess repertoire app that runs in your browser, on a computer or phone, and offline: https://dinsud1.github.io/Chessarie/

- **Repertoire:** any number of repertoires for White and Black. Try moves on the board and save the ones you want to keep. See what masters and players of a chosen rating play, with Stockfish evaluations. Import a repertoire from a Lichess study or a PGN.
- **Training:** spaced repetition of the repertoire you choose. The opponent sometimes makes a mistake for you to punish.
- **Game Review:** link Lichess and Chess.com or import a game, review it move by move at the depth you choose, and see where you leave your repertoire. Accuracy uses the Lichess formula. Deeper analysis adds our own estimate in the style of Chess.com.
- **Puzzles:** classic Lichess puzzles, positions from your repertoire, mistakes from your own games and a daily lesson.
- **Play:** a bot from about 800 to 3000, or a coach that explains moves while you play.

Your data stays in your browser. See the [privacy policy](PRIVATNOST.md).

## Development

```bash
npm ci
npm run dev
```

Checks: `npm run lint`, `npm run build` and `node --experimental-strip-types --test tests/*.mjs`.
The `dist` folder works on any static HTTPS host.

## Licence

Chesserie is free software under the [GNU GPL v3](LICENSE) or later. Parts by other authors are listed in [IZVORI.md](IZVORI.md).

Chesserie is not affiliated with or endorsed by Lichess or Chess.com.
