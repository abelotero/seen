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
```

Usa solo la anon key publica. No uses claves `service_role` en la app.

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
