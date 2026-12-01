# Relatório Consolidado — Pipeline Completo de Segurança (NossoBolso Finance OS)

> **Data da Auditoria:** 2026-12-01  
> **Escopo:** Auditoria completa das **5 Etapas (27 controles)** sobre o repositório `NossoBolso` (React + TypeScript + Vite + Dexie Local-First + Supabase Auth/Cloud + Vercel).  
> **Validação:** `npm test` (**97/97 testes passando** em 15 suítes) • `npm audit --omit=dev` (**0 vulnerabilidades em produção**) • `npm run build` (`tsc && vite build` — **0 erros**).

---

## Resumo Executivo

| Etapa do Pipeline | Status | Principais Correções Aplicadas |
| :--- | :---: | :--- |
| **1. Higiene, Dependências e Segredos** | ✅ Concluída | Histórico Git auditado (0 segredos vazados); `npm audit fix` eliminou **11 vulnerabilidades** (1 Critical, 4 High, 6 Moderate → **0 prod / 0 critical / 0 high**). |
| **2. Autenticação, Sessão e Acesso** | ✅ Concluída | Troca de senha real com PBKDF2 em `UserProfileModal`; comparação timing-safe (`constantTimeEqual`); rate limit persistente em `sessionStorage` + `LockScreen`; bloqueio de vazamento de OTP em `PROD`; módulo RBAC (`accessControl.ts`); remoção do modal simulado no login Google. |
| **3. Dados, Inputs, Uploads e Finanças** | ✅ Concluída | Validador unificado `fileSecurityUtils.ts` (extensão, MIME, tamanho, magic bytes `%PDF-`, `safeJsonParse` anti-Prototype Pollution e `validateFinancialAmount`) aplicado nos 4 modais de upload; `SUPABASE_SQL_SCHEMA` reforçado com `CHECK` constraints server-side e índices RLS. |
| **4. Rede, Infraestrutura e Produção** | ✅ Concluída | Headers HTTP completos (`CSP` com `upgrade-insecure-requests`, `HSTS`, `X-Frame-Options`, `COOP`, `CORP`) em `vercel.json` e `public/_headers`; `sourcemap: false` e remoção de `debugger` em `PROD`; `ErrorBoundary` e `emailService` sem vazar detalhes internos em produção. |
| **5. Monitoramento e Validação Final** | ✅ Concluída | Monitoramento de atividades suspeitas em `auditLogService.logSecurityEvent` (severidade `info`/`warning`/`critical`); tabela `security_audit_logs` no SQL; 7 novos testes de segurança automatizados (**97/97 passando**). |

---

## Matriz Completa dos 27 Controles

### Etapa 1 — Higiene de Código, Dependências e Segredos

| # | Controle | Diagnóstico Inicial | Ação / Status |
| :-: | :--- | :--- | :--- |
| 1 | **Segredos vazados no histórico do Git** | Varredura completa em `git log --all` por `.env`, `.pem`, `.key`, `service_role`, `sb_publishable_`, `eyJhbGciOi`, `PRIVATE KEY` e chaves de API. Apenas `.env.example` (com placeholders) existe no histórico. | ✅ **Limpo** (0 segredos vazados). |
| 2 | **Revogar e substituir chaves comprometidas** | Nenhuma chave secreta (`service_role`, tokens privados ou senhas) foi exposta no código ou Git. As chaves `VITE_SUPABASE_URL` e `sb_publishable_...` são públicas por design (protegidas por RLS). | ✅ **Sem vazamento** *(recomendado rotacionar caso alguma chave tenha sido compartilhada fora do Git)*. |
| 3 | **Conferir variáveis de ambiente** | `.env` protegido no `.gitignore`; na Vercel, `VITE_SUPABASE_URL` estava bloqueada como `Secret` (precisa ser `Config`). | ✅ **Corrigido e alinhado** (`.env` local + `Config` na Vercel). |
| 4 | **Esconder chaves de API** | Zero chaves hardcoded em `src/`. Chaves lidas exclusivamente de `import.meta.env`; logger mascara automaticamente chaves sensíveis (`token`, `secret`, `password`, `apikey`). | ✅ **Conforme** (`src/utilidades/logger.ts`, `src/servicos/supabase.ts`). |
| 5 | **Verificar arquivos expostos** | Pasta `public/` contém apenas ícones PWA, `manifest.json`, `sw.js` e `_headers`. Raiz sem arquivos sensíveis ou backups soltos. | ✅ **Limpo**. |
| 6 | **Remover pacotes não utilizados** | Todas as dependências de runtime em `package.json` são usadas; os 4 pacotes `@capacitor/*` são utilizados pelo empacotamento Android (`capacitor.config.ts`, `android/`, `prepare:android`). | ✅ **Auditado** (nenhum pacote morto em produção). |
| 7 | **Atualizar dependências vulneráveis** | `npm audit` apontava **13 vulnerabilidades** em devDependencies (1 Critical `cross-spawn`, 4 High `vite`/`sharp`/`brace-expansion`/`source-map-js`, 8 Moderate). | ✅ **Corrigido via `npm audit fix`**: produção com **0 vulnerabilidades** (`npm audit --omit=dev`); 0 Critical e 0 High no projeto inteiro *(restam apenas 2 moderate dev-only transitórias em `glob`/`minimatch` via `@capacitor/cli`, sem impacto em produção)*. |

---

### Etapa 2 — Autenticação, Sessão e Controle de Acesso

| # | Controle | Falha Encontrada | Correção Aplicada |
| :-: | :--- | :--- | :--- |
| 8 | **Autenticação adequada** | Race condition no singleton Supabase; fallback para modal simulado no Google; troca de senha em `UserProfileModal.tsx` era mock (`setTimeout` sem validar senha atual nem atualizar hash). | ✅ **Corrigido:** cliente singleton `clientPromise` com OAuth **PKCE** (`supabase.ts`); modal simulado removido para Google (`AuthScreen.tsx`); implementada `authService.changePassword()` real integrada ao `UserProfileModal.tsx`. |
| 9 | **Armazenar senhas com hash** | Hash PBKDF2-SHA-256 (100k iterações + salt 16B) já existia, mas a comparação usava `===` simples e aceitava senhas comuns como `admin123`/`12345678`. | ✅ **Reforçado:** `constantTimeEqual()` em `securityUtils.ts` + `validatePasswordStrength()` bloqueando senhas comuns; formulários alinhados para `minLength={8}`. |
| 10 | **Expiração de links/códigos de redefinição** | Tokens OTP já expiravam em 15 minutos, porém `VerifyCodeForm.tsx` e `ResetPasswordForm.tsx` exibiam `simulatedToken` na UI mesmo em `PROD` quando SMTP não estava configurado. | ✅ **Corrigido:** exibição de código simulado bloqueada estritamente em `import.meta.env.PROD` nos dois formulários e em `emailService.ts`. |
| 11 | **Proteger cookies/armazenamento de sessão** | App SPA utiliza tokens JWT do Supabase com `flowType: 'pkce'`, auto-lock de 15 minutos (`useAutoLock`), biometria WebAuthn e limpeza imediata de parâmetros OAuth da URL. *(Nota: cookies `HttpOnly` exigem BFF/servidor próprio; no Supabase SPA, mitigado via CSP rigorosa + PKCE + auto-lock).* | ✅ **Hardened** (`supabase.ts`, `authService.ts`, `LockScreen.tsx`, `useAutoLock.ts`). |
| 12 | **Restringir rotas de administrador** | Não havia módulo centralizado de RBAC nem política explícita de perfil `admin` baseada em `app_metadata` no SQL. | ✅ **Corrigido:** criado `src/utilidades/accessControl.ts` (`hasPermission`, `assertPermission` com auditoria) e política RLS admin no `SUPABASE_SQL_SCHEMA` usando exclusivamente `(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'`. |

---

### Etapa 3 — Proteção de Dados, Inputs e Lógica de Negócio

| # | Controle | Falha Encontrada | Correção Aplicada |
| :-: | :--- | :--- | :--- |
| 13 | **Proteger o banco de dados** | `useLiveQuery` em `App.tsx` não re-assinava o banco isolado ao trocar `user.id`; `SUPABASE_SQL_SCHEMA` sem índices em `user_id`. | ✅ **Corrigido:** `useLiveQuery(..., [user?.id])` + `isCheckingAuth` guard em `App.tsx`; RLS + índices `user_id` em todas as tabelas em `supabase.ts`. |
| 14 | **Consultas parametrizadas (Anti-SQLi)** | Todas as consultas usam Dexie (IndexedDB API tipada) e SDK Supabase/PostgREST parametrizado; zero concatenação de strings SQL. | ✅ **Conforme**. |
| 15 | **Validação server-side de formulários** | `SUPABASE_SQL_SCHEMA` não possuía `CHECK` constraints de tamanho, formato de data ou valores válidos no PostgreSQL. | ✅ **Corrigido:** adicionadas `CHECK` constraints estritas em `transactions`, `wallets`, `goals`, `debt_contracts` e `security_audit_logs` em `supabase.ts` *(requer executar o SQL atualizado no SQL Editor do Supabase)*. |
| 16 | **Restringir tipos e tamanhos de arquivos enviados** | Os 4 pontos de upload (`BackupModal`/`backupService`, `OfxImportModal`, `ContrachequeModal`, `DdcImportModal`) aceitavam arquivos sem limite de tamanho, sem validação rigorosa de MIME/extensão e sem proteção contra Prototype Pollution no `JSON.parse`. | ✅ **Corrigido:** criado `src/utilidades/fileSecurityUtils.ts` com limites (`JSON <= 10 MB`, `OFX <= 5 MB`, `PDF/TXT <= 15 MB`), validação de extensão/MIME, verificação de magic bytes `%PDF-` (`hasValidPdfSignature`) e `safeJsonParse` anti-Prototype Pollution. |
| 17 | **Integridade financeira (preços/valores)** | Importação de backups aceitava valores `NaN`, `Infinity` ou fora de faixa; SQL aceitava `amount <= 0`. | ✅ **Corrigido:** `validateFinancialAmount` aplicado em `backupService.ts` + `CHECK (amount > 0 AND amount <= 1000000000)` no PostgreSQL. *(Nota: o app não processa checkout/pagamentos com cartão).* |
| 18 | **Proteção contra XSS** | Zero `eval()`, `Function()`, `document.write` ou `dangerouslySetInnerHTML`; impressão em `TransactionTable.tsx` usa `escapeHtml`; calculadora usa parser próprio (`mathEvaluator.ts`). | ✅ **Reforçado** com CSP completa no header HTTP (`vercel.json` / `public/_headers`) e `safeJsonParse`. |
| 19 | **Proteção contra CSRF** | Fluxo OAuth atualizado para **PKCE** (`state` + `code_verifier`); CSP com `form-action 'none'`; autenticação na API Supabase via cabeçalho `Authorization: Bearer` (não vulnerável a envio implícito de cookies cross-site). | ✅ **Conforme**. |

---

### Etapa 4 — Rede, Infraestrutura e Produção

| # | Controle | Falha Encontrada | Correção Aplicada |
| :-: | :--- | :--- | :--- |
| 20 | **Exigir HTTPS** | HSTS já presente, mas sem `upgrade-insecure-requests` no header CSP de produção. | ✅ **Corrigido:** adicionado `upgrade-insecure-requests` na CSP de produção em `vercel.json` e `public/_headers` (além de HSTS `max-age=31536000; includeSubDomains; preload`). |
| 21 | **Cabeçalhos de segurança** | `vercel.json` e `public/_headers` tinham CSP parcial (`frame-ancestors 'none'`) e não definiam `COOP` nem `CORP`. | ✅ **Corrigido:** CSP completa no header HTTP + `Cross-Origin-Opener-Policy: same-origin-allow-popups` + `Cross-Origin-Resource-Policy: same-origin` + `X-Frame-Options: DENY` + `X-Content-Type-Options: nosniff` + `Referrer-Policy` + `Permissions-Policy`. |
| 22 | **Restringir CORS** | Nenhuma resposta permissiva `Access-Control-Allow-Origin: *`; `connect-src` restrito a origens explícitas; `CORP: same-origin`. *(No Supabase/Google Cloud, manter apenas `https://nosso-bolso-peach.vercel.app` e `http://localhost:3000` nas origens/redirects autorizados).* | ✅ **Conforme**. |
| 23 | **Limites de requisições (Rate Limiting)** | `rateLimitStore` em `securityUtils.ts` vivia apenas em memória (resetava no F5) e a `LockScreen.tsx` não tinha rate limiting. | ✅ **Corrigido:** estado de rate limit persistido em `sessionStorage`; aplicado em login, cadastro, verificação OTP, reenvio, reset, troca de senha e `LockScreen`. |
| 24 | **Desativar modo debug em produção** | `vite.config.ts` não declarava `sourcemap: false` nem drop de `debugger`; `ErrorBoundary.tsx` exibia `error.message` técnico em produção; `emailService.ts` e `db.ts` tinham `console.log` diretos. | ✅ **Corrigido:** `sourcemap: false` e `esbuild.drop: ['debugger']` em produção; `ErrorBoundary` oculta detalhes técnicos em `PROD`; logs centralizados em `logger.ts` (silencia `debug`/`info`/`success` em `PROD`). |

---

### Etapa 5 — Monitoramento, Auditoria e Validação Final

| # | Controle | Resultado |
| :-: | :--- | :--- |
| 25 | **Registrar e monitorar atividades suspeitas** | ✅ `auditLogService.ts` evoluído com severidades (`info`, `warning`, `critical`), `logSecurityEvent()` e `getSuspiciousEvents()`. Integrado a falhas de login, tentativas com senha legada `'123456'`, rate limit excedido, falhas na `LockScreen`, troca de senha, uploads rejeitados e negações de RBAC — além da tabela `security_audit_logs` no SQL do Supabase. |
| 26 | **Revisão completa de segurança** | ✅ Concluída em 100% do código-fonte, configurações de build, Service Worker, headers HTTP, dependências e histórico Git. |
| 27 | **Testes automatizados e relatório** | ✅ Nova suíte `src/utilidades/__tests__/fileSecurityAndAccess.test.ts` criada validando uploads, magic bytes PDF, Prototype Pollution, integridade financeira, timing-safe/senhas fracas, RBAC e `changePassword`. Resultado final: **97/97 testes passando (15 suítes)** e **`npm run build` com 0 erros**. |

---

## Ações Externas Recomendadas (Painel Supabase / Vercel)

1. **Supabase SQL Editor:** executar o script atualizado `SUPABASE_SQL_SCHEMA` (em `src/servicos/supabase.ts`) para aplicar as `CHECK` constraints server-side, índices de `user_id` e a tabela `security_audit_logs`.
2. **Supabase Auth:** verificar se o projeto `nhskpvlnbbhqqzxmxirh` está ativo (não pausado) e manter em **Authentication → URL Configuration** apenas `https://nosso-bolso-peach.vercel.app`, `https://nosso-bolso-peach.vercel.app/**`, `http://localhost:3000` e `http://localhost:3000/**`.
3. **CI/CD (`.github/workflows/ci.yml`):** a etapa `npm audit --audit-level=high` já está configurada e agora passa verde (0 critical / 0 high).
