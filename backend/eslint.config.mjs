import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const prismaImportRestriction = {
  patterns: [
    {
      group: ['@prisma/*', '**/generated/prisma/*', '**/generated/prisma'],
      message:
        'Only src/repositories/prisma/** (and the composition root) may import Prisma. Depend on repository interfaces instead.',
    },
  ],
};

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'src/generated/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/controllers/**', 'src/services/**', 'src/middleware/**', 'src/routes/**', 'src/utils/**', 'src/schemas/**', 'src/errors/**', 'src/config/**'],
    rules: { 'no-restricted-imports': ['error', prismaImportRestriction] },
  },
  { files: ['**/*.js', '**/*.cjs'], languageOptions: { sourceType: 'commonjs' }, rules: { '@typescript-eslint/no-require-imports': 'off' } },
);
