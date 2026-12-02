# Hisseki

Proof of Human Process on Stellar. Hisseki registra el proceso de una obra en el tiempo y lo deja verificable, sin wallets para quien crea y sin cuenta para quien verifica.

Este repositorio es el MVP web del track Open / Builder Tools (Build Your Bridge). La app vive en `apps/web`. El contrato Soroban (`contracts/hisseki`) y el paquete `@hisseki/sdk` (`packages/hisseki-sdk`) se integran en ramas aparte: la web habla con un adaptador local que replica los mismos cinco métodos.

## App

```bash
cd apps/web
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

| Ruta | Qué es |
| --- | --- |
| `/` | Entrada editorial |
| `/w/tucara/obra-demo-01` | Ficha pública de la obra demo (`/w/work_demo_01` redirige aquí) |
| `/compare` | Pantalla partida: imagen generada vs. proceso humano |
| `/studio/login` | Acceso con Passkey, o sesión demo |
| `/studio` | Obras del artista |
| `/studio/work/artist/slug` | Desafíos, hitos y sello |
| `/protocol` | SDK y verificador en vivo |

`npm run typecheck` y `npm run build` corren dentro de `apps/web`.

La sesión demo entra como `@tucara` si dejas el nombre vacío, y muestra la obra sellada de ejemplo.

## Protocolo

`apps/web/src/lib/protocol` expone `canonicalWorkId`, `openWork(artist, slug)`, `issueChallenge` (`options.caller`), `recordMilestone` y `sealWork` (`options.artist`), `verify`, `deriveChallengeCode` y `sha256Hex`. El id de una obra es `artist/slug`. Cada desafío lleva un salt de 16 bytes. El adaptador en memoria persiste en `apps/web/.data` (no se versiona). Para usar `@hisseki/sdk`, cambia el provider en `apps/web/src/lib/protocol/index.ts`.

Variables de Passkey: copia `apps/web/.env.example`.
