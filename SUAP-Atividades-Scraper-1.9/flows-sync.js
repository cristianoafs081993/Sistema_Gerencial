/**
 * Guarda os fluxos da extensão na conta do SIAGES (tabela extension_flows), como os atalhos de texto.
 * chrome.storage.sync ("siages-flows") continua sendo a cópia lida pelo popup e pela paleta; este
 * módulo reconcilia essa cópia com a linha do usuário. Na primeira sincronização do perfil, une as
 * duas cópias pelo id do fluxo, para não perder fluxo criado em nenhum lado.
 */
(function (scope) {
  const TABLE = 'extension_flows';
  const FLOWS_KEY = 'siages-flows';
  const STATE_KEY = 'siages-flows-sync-state';
  const PULL_INTERVAL_MS = 5 * 60 * 1000;
  const MAX_FLOWS_BYTES = 60000;

  function cleanState(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const flows = Array.isArray(value.flows)
      ? value.flows.filter((flow) => flow && typeof flow === 'object' && typeof flow.id === 'string' && flow.id)
      : [];
    const importadas = Array.isArray(value.importadas) ? value.importadas.filter((key) => typeof key === 'string') : [];
    return { version: 1, flows, migratedAt: typeof value.migratedAt === 'string' ? value.migratedAt : '', importadas };
  }

  function signature(state) {
    const clean = cleanState(state);
    return clean ? JSON.stringify([clean.flows, [...clean.importadas].sort()]) : '';
  }

  // Primeira passada: fluxos dos dois lados, sem repetir id (vale a versão do SIAGES).
  function firstMerge(local, remote) {
    const ids = new Set(remote.flows.map((flow) => flow.id));
    return {
      version: 1,
      flows: [...remote.flows, ...local.flows.filter((flow) => !ids.has(flow.id))].slice(0, 30),
      migratedAt: remote.migratedAt || local.migratedAt || new Date().toISOString(),
      importadas: [...new Set([...remote.importadas, ...local.importadas])].slice(-60),
    };
  }

  function createFlowsSync({ syncStorage, localStorage, getAccessToken, fetchRest, now = () => Date.now() }) {
    let running = null;
    let rerun = false;

    async function readState() {
      const stored = await localStorage.get(STATE_KEY).catch(() => ({}));
      return stored?.[STATE_KEY] || {};
    }

    async function writeState(state) {
      await localStorage.set({ [STATE_KEY]: state });
    }

    async function readLocal() {
      const stored = await syncStorage.get(FLOWS_KEY);
      return cleanState(stored?.[FLOWS_KEY]);
    }

    async function readToken() {
      try {
        return (await getAccessToken()) || null;
      } catch {
        return null;
      }
    }

    async function readRemote(token) {
      const rows = await fetchRest(`${TABLE}?select=flows,updated_at&limit=1`, token);
      const row = Array.isArray(rows) ? rows[0] : null;
      return row ? cleanState(row.flows) : null;
    }

    async function pushRemote(token, state) {
      if (new TextEncoder().encode(JSON.stringify(state)).length > MAX_FLOWS_BYTES) {
        throw new Error('Os fluxos excedem o limite de sincronização do SIAGES.');
      }
      await fetchRest(`${TABLE}?on_conflict=tenant_id`, token, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ flows: state }),
      });
    }

    async function run() {
      const token = await readToken();
      if (!token) return { ok: false, skipped: 'sem-sessao' };
      const syncState = await readState();
      const local = await readLocal();
      const remote = await readRemote(token);

      // Perfil que ainda não abriu fluxos (sem migração local): só recebe o que está na conta.
      if (!local) {
        if (!remote) return { ok: true, skipped: 'sem-fluxos' };
        await writeState({ signature: signature(remote), syncedAt: now() });
        await syncStorage.set({ [FLOWS_KEY]: remote });
        return { ok: true, pulled: true };
      }
      const localSignature = signature(local);
      if (!remote) {
        await pushRemote(token, local);
        await writeState({ signature: localSignature, syncedAt: now() });
        return { ok: true, pushed: true };
      }
      const remoteSignature = signature(remote);
      if (remoteSignature === localSignature) {
        await writeState({ signature: localSignature, syncedAt: now() });
        return { ok: true, skipped: 'sem-alteracao' };
      }

      let next;
      if (!syncState.signature) next = firstMerge(local, remote);
      else if (localSignature !== syncState.signature) next = local;
      else next = remote;

      const nextSignature = signature(next);
      // Marca o estado antes de gravar para o ouvinte de storage.onChanged não reenviar o que chegou.
      await writeState({ signature: nextSignature, syncedAt: now() });
      if (nextSignature !== localSignature) await syncStorage.set({ [FLOWS_KEY]: next });
      if (nextSignature !== remoteSignature) await pushRemote(token, next);
      return { ok: true, pushed: nextSignature !== remoteSignature, pulled: nextSignature !== localSignature };
    }

    function reconcile() {
      if (running) {
        rerun = true;
        return running;
      }
      running = (async () => {
        try {
          let result = await run();
          while (rerun) {
            rerun = false;
            result = await run();
          }
          return result;
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        } finally {
          running = null;
          rerun = false;
        }
      })();
      return running;
    }

    async function reconcileIfStale() {
      const state = await readState();
      if (state.syncedAt && now() - state.syncedAt < PULL_INTERVAL_MS) return { ok: true, skipped: 'recente' };
      return reconcile();
    }

    return { reconcile, reconcileIfStale };
  }

  scope.SiagesFlowsSync = {
    TABLE,
    FLOWS_KEY,
    STATE_KEY,
    PULL_INTERVAL_MS,
    cleanState,
    signature,
    firstMerge,
    createFlowsSync,
  };
})(globalThis);
