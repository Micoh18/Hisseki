# Hisseki (筆跡)

**Proof of Human Process on Stellar.** Track Open / Builder Tools, Build Your Bridge.

Hisseki acompaña a quien crea. Pide un código que no se puede conocer de antemano, lo deja en una capa del lienzo y ancla el hito. Quien verifica abre un enlace y ve el tiempo entre hitos. Sin wallet para quien crea y sin cuenta para quien verifica.

La licencia es [Apache 2.0](LICENSE).

## Qué problema encarece

Ningún sistema demuestra, con certeza absoluta, que una imagen no fue fabricada por alguien con tiempo, herramientas y ganas de engañar. Hisseki no promete eso.

Lo que hace es **encarecer la falsificación**. Un desafío `HK-XXXX` se mezcla con un salt de 16 bytes y con el ledger en el que entra la transacción. El código no se puede precalcular, se escribe en el proceso y el siguiente hito cae en otro ledger, más tarde. Repetir eso —capas del lienzo, capturas, timelapse y un sello final— lleva horas o días. Una imagen generada en segundos no tiene esa historia. Falsificarla después obliga a rehacer el tiempo.

Eso no es infalibilidad. Es una diferencia de costo, de tiempo y de evidencia pública.

## Arquitectura

Tres capas. La web no reimplementa el protocolo: llama a `@hisseki/sdk`.

```text
apps/web                  Next.js. Passkeys, estudio, ficha pública.
        │
        ▼
packages/hisseki-sdk      Cliente TypeScript. Mismos métodos que el contrato.
        │
        ▼
contracts/hisseki         Contrato Soroban. open_work, issue_challenge,
                          record_milestone, seal_work, verify.
```

| Ruta | Rol |
| --- | --- |
| `contracts/hisseki` | Estado on-chain. El id de una obra es `dirección G…/slug`. |
| `packages/hisseki-sdk` | `HissekiClient`, `canonicalWorkId`, `deriveChallengeCode`, `sha256Hex`, `InMemoryMockTransport`, `OpenZeppelinRelayerAdapter`. |
| `apps/web` | Estudio, verificación y el enchufe al SDK. |

### Ids

El identificador canónico es `<StellarAddress G…>/<slug>`, por ejemplo `G…/obra-demo-01`. Lo arma `canonicalWorkId`. Dos artistas pueden usar el mismo slug; ninguno ocupa el id del otro.

La web también resuelve alias:

| Entrada | Qué abre |
| --- | --- |
| `/w/tucara/obra-demo-01` | La obra demo, por handle |
| `/w/@tucara/obra-demo-01` | El mismo alias |
| `/w/work_demo_01` | Redirige a la URL amigable |
| `/w/G…/obra-demo-01` | El id canónico, cuando la dirección es la de esa obra |

### Transporte

La elección está en `apps/web/src/lib/protocol/runtime.ts`.

- **Por defecto**, el contrato publicado en Stellar Testnet. Si además existe `CHANNELS_API_KEY`, las escrituras salen por `OpenZeppelinRelayerAdapter` (el artista no paga el fee). La clave se lee solo en el servidor, en las rutas `/api`, y no se envía al navegador. `verify` no necesita relayer. Un ledger o un `txHash` solo se enlaza cuando la confirmación vino de Testnet. Si el envío de un desafío no se confirma, la interfaz muestra el error y no inventa un `HK-XXXX`.
- **Con** `NEXT_PUBLIC_HISSEKI_CONTRACT_ID` vacío: `InMemoryMockTransport`. La interfaz dice «Demo local · pendiente de anclaje en Testnet». No hay enlace a `stellar.expert` para una transacción o un ledger que no existen.

## Flujo Proof of Human Process

1. **Passkey.** Quien crea entra con WebAuthn (secp256r1, Passkey Smart Account). Hay una sesión demo para recorrer el estudio sin autenticador.
2. **`openWork(artist, { workId: slug })`.** `artist` es la dirección `G…`. El slug es local. El contrato guarda `G…/slug`.
3. **`issueChallenge(workId, { caller })`.** Emite `HK-XXXX`. El salt de 16 bytes viaja con el desafío para que cualquiera pueda recomputar el código. `caller` es quien crea la obra, o el admin del protocolo.
4. **`recordMilestone(workId, challengeId, hashes, label, { artist })`.** Ancla el SHA-256 de la captura. El hito copia el salt. El código es de un solo uso.
5. **`sealWork(workId, challengeId, exportHash, timelapseHash, { artist })`.** El segundo argumento es el desafío de cierre. Hace falta al menos un hito previo. El `SealRecord` guarda `challengeId`, `challengeCode`, `challengeSalt`, `challengeIssuedLedger` y `challengeIssuedAt`. El paquete que está en `main` todavía no recibe `challengeId`; `apps/web/src/lib/protocol/sdk-forward.ts` llama la firma nueva cuando el SDK ya la trae, y la actual mientras tanto, sin tocar `packages/hisseki-sdk`.
6. **`verify(workId)`.** Lectura pública, sin wallet. Devuelve la línea de tiempo.

El relayer (OpenZeppelin Channels en Testnet) paga el fee. Quien verifica no firma nada.

## Cómo se compara

| Enfoque | Qué deja ver | Qué no es |
| --- | --- | --- |
| **Hisseki** | El proceso en el tiempo: desafíos impredecibles, hitos con hash, sello. | Una garantía absoluta contra un ataque paciente. |
| **C2PA / Content Credentials** | Quién firmó un archivo y con qué herramienta, en el momento de exportar. | Una historia de cómo se hizo la obra antes de esa firma. |
| **Timestamping o hash del archivo final** | Que un archivo existía en un instante. | Prueba de proceso. Un archivo generado en segundos también se puede hashear. |
| **Detectores de IA** | Una probabilidad sobre píxeles. | Evidencia de autoría, y se degradan cuando cambia el generador. |
| **StellarProof** | Verificación de conocimiento cero de edad o identidad. | **No** es proof-of-existence ni prueba de proceso creativo. |

## Uso de IA

En el diseño, el código y esta documentación se usaron herramientas de IA como asistencia. Las decisiones de arquitectura, el contrato, el SDK y lo que se muestra en la ficha las revisa el equipo. La IA no sustituye esa revisión ni firma el trabajo.

## Ponerlo en marcha

Hace falta Node.js 20 o superior. El contrato pide Rust 1.91 o superior (el `rust-toolchain.toml` del crate fija el canal stable) y el target `wasm32v1-none` solo si vas a compilar el Wasm.

### Contrato

```bash
cd contracts/hisseki
cargo test
cargo clippy --all-targets -- -D warnings
```

El contrato ya está en Stellar Testnet:

| | |
| --- | --- |
| Contract ID | `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA` |
| Explorador | https://stellar.expert/explorer/testnet/contract/CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA |
| Admin | `GBUJEX7PEDSLR6ZM6BPA2IF4FFDY2W2OYPVA3IHQXVE4OUZO3XIDKGJZ` |
| `challenge_ttl_secs` | `1800` |
| `min_milestone_interval_secs` | `0` |

Ese Contract ID es el valor por defecto de `NEXT_PUBLIC_HISSEKI_CONTRACT_ID`. El script de despliegue sigue en `contracts/hisseki/scripts/deploy-testnet.sh`.

### SDK

```bash
cd packages/hisseki-sdk
npm ci
npx tsc --noEmit
npm run build
npm test
```

### Web

```bash
cd apps/web
cp .env.example .env.local
npm ci
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). En el estudio, «Probar sin autenticador» entra como `@tucara`.

Variables de Testnet. El Contract ID es el despliegue publicado. `CHANNELS_API_KEY` se deja vacío: no es un secreto para el repositorio.

```bash
NEXT_PUBLIC_STELLAR_NETWORK=testnet
NEXT_PUBLIC_STELLAR_RPC_URL=https://soroban-testnet.stellar.org
NEXT_PUBLIC_HISSEKI_CONTRACT_ID=CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA
CHANNELS_BASE_URL=https://channels.openzeppelin.com/testnet
CHANNELS_API_KEY=
```

`CHANNELS_API_KEY` y `CHANNELS_BASE_URL` se leen solo en el servidor. No llevan el prefijo `NEXT_PUBLIC_` y no se registran en logs. Sin la API key, una escritura dice que falta el relayer y no finge un anclaje. Con el Contract ID vacío, la app se queda en el mock y lo dice en pantalla.

`npm run typecheck` y `npm run build` corren dentro de `apps/web`. El build de la web necesita antes `npm run build` en `packages/hisseki-sdk`, porque el paquete publica `dist/`. El workflow de GitHub Actions lo hace en ese orden.

## CI

`.github/workflows/ci.yml` corre tres jobs: `cargo test` y `cargo clippy` del contrato, `tsc`, build y `vitest` del SDK, y typecheck más build de la web.
