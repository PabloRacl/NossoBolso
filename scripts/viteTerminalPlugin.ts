import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import type { Plugin, ViteDevServer } from 'vite';

interface TerminalPluginOptions {
  appName: string;
  version: string;
  supabaseUrl?: string;
  supabaseConfigured: boolean;
}

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  brightGreen: '\x1b[92m',
  cyan: '\x1b[36m',
  brightCyan: '\x1b[96m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
  white: '\x1b[97m',
  bgGreen: '\x1b[42m\x1b[30m',
  bgCyan: '\x1b[46m\x1b[30m',
  bgYellow: '\x1b[43m\x1b[30m',
  bgRed: '\x1b[41m\x1b[97m',
} as const;

function getTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${ANSI.gray}${hh}:${mm}:${ss}${ANSI.reset}`;
}

function getSupabaseHost(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return rawUrl;
  }
}

function isNoisyAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/@vite') ||
    pathname.startsWith('/@fs') ||
    pathname.startsWith('/@id') ||
    pathname.startsWith('/@react-refresh') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/assets/') ||
    /\.(css|js|ts|tsx|jsx|map|svg|png|jpg|jpeg|webp|ico|woff2?|json)$/i.test(pathname)
  );
}

function printServerDashboard(
  server: ViteDevServer,
  options: TerminalPluginOptions
): void {
  const localUrls = server.resolvedUrls?.local ?? [];
  const networkUrls = server.resolvedUrls?.network ?? [];
  const primaryLocal = localUrls[0] || `http://localhost:${server.config.server.port ?? 3000}/`;
  const cleanOrigin = primaryLocal.replace(/\/+$/, '');
  const supabaseHost = getSupabaseHost(options.supabaseUrl);

  const line = `${ANSI.gray}${'─'.repeat(62)}${ANSI.reset}`;

  const rows: string[] = [
    '',
    `${ANSI.gray}┌${'─'.repeat(62)}┐${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}  ${ANSI.bgGreen}${ANSI.bold} ${options.appName} ${ANSI.reset} ${ANSI.brightGreen}Finance OS${ANSI.reset} ${ANSI.gray}v${options.version}${ANSI.reset}`,
    `${ANSI.gray}├${'─'.repeat(62)}┤${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}  ${ANSI.bold}${ANSI.white}SERVIDOR LOCAL${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}    ${ANSI.brightGreen}➜${ANSI.reset}  ${ANSI.bold}Local:${ANSI.reset}    ${ANSI.brightCyan}${primaryLocal}${ANSI.reset}`,
    ...(networkUrls.length > 0
      ? networkUrls.map(
          (netUrl) =>
            `${ANSI.gray}│${ANSI.reset}    ${ANSI.cyan}➜${ANSI.reset}  ${ANSI.bold}Rede:${ANSI.reset}     ${ANSI.cyan}${netUrl}${ANSI.reset}`
        )
      : [
          `${ANSI.gray}│${ANSI.reset}    ${ANSI.gray}➜  Rede:     use --host para expor na rede local${ANSI.reset}`,
        ]),
    `${ANSI.gray}├${'─'.repeat(62)}┤${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}  ${ANSI.bold}${ANSI.white}AMBIENTE & INTEGRAÇÕES${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}    ${ANSI.bold}Runtime:${ANSI.reset}    Node ${process.version}  ${ANSI.gray}•${ANSI.reset}  Modo ${server.config.mode}`,
    options.supabaseConfigured
      ? `${ANSI.gray}│${ANSI.reset}    ${ANSI.bold}Supabase:${ANSI.reset}   ${ANSI.brightGreen}● Conectado${ANSI.reset} ${ANSI.gray}(${supabaseHost ?? 'configurado'})${ANSI.reset}`
      : `${ANSI.gray}│${ANSI.reset}    ${ANSI.bold}Supabase:${ANSI.reset}   ${ANSI.yellow}○ Modo Local-First${ANSI.reset} ${ANSI.gray}(variáveis .env ausentes)${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}    ${ANSI.bold}OAuth URL:${ANSI.reset}  ${ANSI.cyan}${cleanOrigin}${ANSI.reset}`,
    `${ANSI.gray}├${'─'.repeat(62)}┤${ANSI.reset}`,
    `${ANSI.gray}│${ANSI.reset}  ${ANSI.gray}Atalhos:${ANSI.reset} ${ANSI.bold}r${ANSI.reset} reiniciar  ${ANSI.gray}•${ANSI.reset}  ${ANSI.bold}o${ANSI.reset} abrir navegador  ${ANSI.gray}•${ANSI.reset}  ${ANSI.bold}c${ANSI.reset} limpar  ${ANSI.gray}•${ANSI.reset}  ${ANSI.bold}q${ANSI.reset} sair`,
    `${ANSI.gray}└${'─'.repeat(62)}┘${ANSI.reset}`,
    `${getTime()} ${ANSI.bgGreen} PRONTO ${ANSI.reset} Servidor aguardando requisições...`,
    line,
  ];

  console.log(rows.join('\n'));
}

export function nossoBolsoTerminalPlugin(options: TerminalPluginOptions): Plugin {
  let buildStartTime = 0;

  return {
    name: 'nosso-bolso-terminal-ui',

    configureServer(server: ViteDevServer) {
      // Substitui a saída padrão do Vite por um painel estruturado e legível
      server.printUrls = () => {
        printServerDashboard(server, options);
      };

      // Middleware de observabilidade limpa para rotas relevantes e callbacks OAuth
      server.middlewares.use(
        (req: IncomingMessage, res: ServerResponse, next: () => void) => {
          const startedAt = Date.now();
          const rawUrl = req.url || '/';

          res.on('finish', () => {
            const elapsedMs = Date.now() - startedAt;
            const status = res.statusCode;

            let parsedUrl: URL;
            try {
              parsedUrl = new URL(rawUrl, 'http://localhost');
            } catch {
              return;
            }

            const pathname = parsedUrl.pathname;
            const hasOAuthCode = parsedUrl.searchParams.has('code');
            const oauthErr =
              parsedUrl.searchParams.get('error') ||
              parsedUrl.searchParams.get('error_code');

            if (oauthErr) {
              console.log(
                `${getTime()} ${ANSI.bgRed} OAUTH ${ANSI.reset} Callback retornou erro: ${ANSI.red}${oauthErr}${ANSI.reset} ${ANSI.gray}(${elapsedMs}ms)${ANSI.reset}`
              );
              return;
            }

            if (hasOAuthCode) {
              console.log(
                `${getTime()} ${ANSI.bgCyan} OAUTH ${ANSI.reset} Retorno PKCE recebido em ${ANSI.cyan}${pathname}${ANSI.reset} ${ANSI.gray}(code=[PROTEGIDO] • ${elapsedMs}ms)${ANSI.reset}`
              );
              return;
            }

            if (status >= 400) {
              console.log(
                `${getTime()} ${ANSI.bgRed} ${status} ${ANSI.reset} ${req.method || 'GET'} ${pathname} ${ANSI.gray}(${elapsedMs}ms)${ANSI.reset}`
              );
              return;
            }

            if (!isNoisyAssetPath(pathname)) {
              const statusColor = status >= 300 ? ANSI.yellow : ANSI.brightGreen;
              console.log(
                `${getTime()} ${ANSI.gray}[HTTP]${ANSI.reset} ${statusColor}${status}${ANSI.reset} ${ANSI.bold}${req.method || 'GET'}${ANSI.reset} ${pathname} ${ANSI.gray}(${elapsedMs}ms)${ANSI.reset}`
              );
            }
          });

          next();
        }
      );
    },

    handleHotUpdate(ctx) {
      const relativeFile = path
        .relative(process.cwd(), ctx.file)
        .replace(/\\/g, '/');
      console.log(
        `${getTime()} ${ANSI.bgYellow} HMR ${ANSI.reset} Atualizado ${ANSI.yellow}${relativeFile}${ANSI.reset}`
      );
      return ctx.modules;
    },

    buildStart() {
      if (process.env.VITEST) return;
      buildStartTime = Date.now();
    },

    closeBundle() {
      if (process.env.VITEST || !buildStartTime) return;
      const elapsedSec = ((Date.now() - buildStartTime) / 1000).toFixed(2);
      console.log(
        `\n${getTime()} ${ANSI.bgGreen} BUILD OK ${ANSI.reset} ${options.appName} v${options.version} compilado em ${ANSI.brightGreen}${elapsedSec}s${ANSI.reset}\n`
      );
      buildStartTime = 0;
    },
  };
}
