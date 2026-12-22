# Notenbank 🎼

*Die Bank für deine Noten.* – In German, *Noten* are both sheet music and bank notes.

Self-hosted sheet music and guitar chord/tab reader, optimised for Android tablets.

- **Sheet music** (PDF/images) for piano and other instruments: fast page turning with tap,
  swipe or Bluetooth pedal, setlists.
- **Guitar chord sheets/tabs** (ChordPro): transpose, capo, chord diagrams for standard tuning.
- **Metadata** (artist, composer, year, genre, key, …), extracted automatically where possible,
  used for faceted search.

## Tech stack

| Part | Technology |
|---|---|
| API | OpenAPI 3.0, contract first (`api/openapi.yaml`) |
| Backend | Java 21+, Quarkus, PostgreSQL, Flyway, PDFBox |
| Frontend | Angular (PWA), pdf.js, generated API client |
| Auth | OIDC (Keycloak) |
| Deployment | Docker Compose, GitHub Actions, GHCR |

## Documentation

- [Technical requirements](docs/REQUIREMENTS.md)
- Roadmap: [issues labelled `essential`](../../issues?q=label%3Aessential) (MVP) and
  [`advanced`](../../issues?q=label%3Aadvanced)

## Quick start

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: `cd backend && ./mvnw quarkus:dev` and
`cd frontend && npm install && npm start`, then open http://localhost:4200.

## Repository layout

```
api/        OpenAPI contract
backend/    Quarkus application
frontend/   Angular application
deploy/     docker-compose & container config
docs/       requirements and design docs
```

## License

MIT – see [LICENSE](LICENSE).
