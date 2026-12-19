import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

// ESLint 9 (configuração "flat"); as regras continuam as do next/core-web-vitals.
const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ['.next/', 'node_modules/', 'out/', 'prospeccao/', 'video/'] },
  ...compat.extends('next/core-web-vitals'),
];

export default config;
