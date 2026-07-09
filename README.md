# Seen

Seen es una app premium para registrar fauna observada en libertad, construir una coleccion personal y consultar especies, colecciones y perfil desde Supabase.

## Stack

- Expo
- React Native
- TypeScript
- Supabase

## Instalacion

```sh
pnpm install
```

## Variables de entorno

Crea el archivo local de entorno a partir del ejemplo:

```sh
cp .env.example .env
```

Completa `.env` con las claves publicas de Supabase:

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=
RNMAPBOX_MAPS_DOWNLOAD_TOKEN=
```

Usa solo la anon key publica. No uses claves `service_role` en la app.

## Mapbox

La pantalla de mapa usa `@rnmapbox/maps`, que necesita codigo nativo. En Expo Go
Seen muestra un fallback seguro para evitar crashes; el mapa real solo se carga
en una development build.

Para generar una development build local:

```sh
npx expo prebuild
npx expo run:android
```

Para iOS, usa:

```sh
npx expo prebuild
npx expo run:ios
```

Antes de compilar Android, define `RNMAPBOX_MAPS_DOWNLOAD_TOKEN` para que Gradle
pueda descargar los artefactos nativos de Mapbox. Para usar el mapa en runtime,
define tambien `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN`.

## Arrancar la app

```sh
pnpm start
```

Para abrir directamente en web:

```sh
pnpm web
```

## Comprobacion de tipos

```sh
pnpm typecheck
```
