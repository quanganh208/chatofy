// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Service boundaries. `src/services/<svc>` may import its own folder, `src/libs`
 * and `src/prisma`, never another service; `src/libs` may import no service.
 * Each service will run as its own process, so an import across that line is
 * code its image would have to carry. `no-restricted-imports` matches the
 * specifier text, so the patterns name a service folder reached by `../`.
 */
const SERVICES = [
  'identity',
  'workspace',
  'billing',
  'conference',
  'realtime-translate',
];

/**
 * Cross-service imports that remain until each gets a port with an in-process
 * and an HTTP adapter. Every entry names the file, the services it may still
 * reach, and the edge. Delete an entry when its edge is gone; the list is meant
 * to end empty. Specs follow the file they test.
 */
export const BOUNDARY_ALLOWLIST = [
  // CREDIT_LEDGER, resolved in-process from billing's CreditsModule.
  { files: ['src/libs/minutes-core/minutes-pass.ts'], reach: ['billing'] },
  {
    files: ['src/services/workspace/minutes/minutes.service.ts'],
    reach: ['billing'],
  },
  {
    files: [
      'src/services/conference/conference/services/conference-minutes.service.ts',
    ],
    reach: ['billing'],
  },
  {
    files: [
      'src/services/realtime-translate/metering/meter-lease-sync.ts',
      'src/services/realtime-translate/metering/translation-meter.ts',
      'src/services/realtime-translate/translate/translate.controller.ts',
    ],
    reach: ['billing'],
  },
  // AuthModule for AUTH_ADAPTER and AuthService, plus CreditsModule for the ledger.
  {
    files: [
      'src/services/workspace/minutes/minutes.module.ts',
      'src/services/realtime-translate/translate/translate.module.ts',
    ],
    reach: ['identity', 'billing'],
  },
  {
    files: [
      'src/services/workspace/translation-contexts/translation-contexts.module.ts',
      'src/services/workspace/conversations/conversations.module.ts',
      'src/services/workspace/teams/teams.module.ts',
      'src/services/workspace/glossaries/glossaries.module.ts',
    ],
    reach: ['identity'],
  },
  // AuthMailer: the team invite mail reuses identity's link builder.
  {
    files: ['src/services/workspace/teams/invites/team-invites.service.ts'],
    reach: ['identity'],
  },
  // SessionTerminator: identity ends a user's live sockets on a password change.
  {
    files: [
      'src/services/realtime-translate/translate/translate.gateway.ts',
      'src/services/realtime-translate/translate/translate.gateway.spec.ts',
      'src/services/conference/conference/conference.gateway.ts',
    ],
    reach: ['identity'],
  },
  // PipelineTranslatorService for meeting chat, plus SessionTerminator in the spec.
  {
    files: [
      'src/services/conference/conference/services/conference-chat.service.ts',
      'src/services/conference/conference/conference.gateway.spec.ts',
    ],
    reach: ['identity', 'realtime-translate'],
  },
  // The conference root: AUTH_ADAPTER, translation, minutes and the ledger.
  {
    files: ['src/services/conference/conference/conference.module.ts'],
    reach: ['identity', 'realtime-translate', 'workspace', 'billing'],
  },
];

/** The pattern that refuses a relative import reaching any of `services`. */
const reaching = (services) => ({
  regex: `^(\\.\\./)+(${services.join('|')})/`,
  message:
    'Another service is reached through a port, not an import (eslint.config.mjs).',
});

/** One block per service, then one per allowlist entry narrowing its file's rule. */
function boundaryBlocks() {
  const allowlisted = BOUNDARY_ALLOWLIST.flatMap((entry) => entry.files);
  const ownerOf = (file) =>
    SERVICES.find((svc) => file.startsWith(`src/services/${svc}/`));
  const rule = (refused) => ({
    'no-restricted-imports': ['error', { patterns: [reaching(refused)] }],
  });
  return [
    ...SERVICES.map((svc) => ({
      files: [`src/services/${svc}/**/*.ts`],
      ignores: allowlisted,
      rules: rule(SERVICES.filter((other) => other !== svc)),
    })),
    {
      files: ['src/libs/**/*.ts'],
      ignores: allowlisted,
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                regex: '^(\\.\\./)+services/',
                message:
                  'A lib is shared by every service and imports none of them.',
              },
            ],
          },
        ],
      },
    },
    ...BOUNDARY_ALLOWLIST.map((entry) => {
      const owner = ownerOf(entry.files[0]);
      const refused = SERVICES.filter(
        (svc) => svc !== owner && !entry.reach.includes(svc),
      );
      return {
        files: entry.files,
        rules: owner
          ? rule(refused)
          : {
              // A lib: still refused every service but the ones it reaches.
              'no-restricted-imports': [
                'error',
                {
                  patterns: [
                    {
                      regex: `^(\\.\\./)+services/(${refused.join('|')})/`,
                      message:
                        'A lib is shared by every service and imports none of them.',
                    },
                  ],
                },
              ],
            },
      };
    }),
  ];
}

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
    },
  },
  ...boundaryBlocks(),
);
