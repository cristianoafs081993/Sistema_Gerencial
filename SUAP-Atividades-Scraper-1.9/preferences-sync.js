/**
 * Guarda na conta do SIAGES (tabela extension_user_preferences, isolada por tenant_id = auth.uid())
 * as configurações pessoais da extensão que antes ficavam apenas no Chrome:
 * - siages-user-preferences: modelos de despacho de liquidação, atalhos de encaminhamento/upload/documento,
 *   grupos de documentos e blocos ocultos do resumo;
 * - siages-despacho-custom-models: modelos personalizados extras de despacho de liquidação;
 * - siages-deduction-patterns-v1: padrões aprendidos de deduções/retenções SIAFI.
 *
 * Mantém a cópia local em chrome.storage para leitura instantânea pelas abas e popup, reconciliando
 * automaticamente com o Supabase ao entrar, ao editar e periodicamente. Em computadores compartilhados,
 * se outro usuário entrar no SIAGES no mesmo perfil do Chrome, nunca sobe as configurações deixadas pelo
 * usuário anterior para a conta do novo usuário.
 */
(function (scope) {
  const TABLE = 'extension_user_preferences';
  const PREFERENCES_KEY = 'siages-user-preferences';
  const CUSTOM_MODELS_KEY = 'siages-despacho-custom-models';
  const DEDUCTION_PATTERNS_KEY = 'siages-deduction-patterns-v1';
  const STATE_KEY = 'siages-user-preferences-sync-state';
  const OWNER_KEY = 'siages-user-preferences-owner-id';
  const PULL_INTERVAL_MS = 5 * 60 * 1000;
  const MAX_COLUMN_BYTES = 128000;
  const SYNC_STORAGE_MAX_BYTES = 7800;
  const DEDUCTION_SYNC_MAX_BYTES = 7500;
  const MAX_CUSTOM_MODELS = 15;

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function byteLength(value) {
    const json = JSON.stringify(value);
    return typeof TextEncoder === 'function' ? new TextEncoder().encode(json).length : json.length * 2;
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
    if (isPlainObject(value)) {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
    }
    return JSON.stringify(value);
  }

  function cleanPreferences(value) {
    return isPlainObject(value) ? value : {};
  }

  function cleanCustomModels(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
      if (!isPlainObject(item)) continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const nome = typeof item.nome === 'string' ? item.nome.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
      const texto = typeof item.texto === 'string' ? item.texto.trim().slice(0, 3800) : '';
      if (!id || seen.has(id) || !nome || !texto) continue;
      seen.add(id);
      out.push({
        id,
        nome,
        destinatario: typeof item.destinatario === 'string' ? item.destinatario.trim().slice(0, 300) : '',
        assunto: typeof item.assunto === 'string' ? item.assunto.trim().slice(0, 200) : '',
        texto,
      });
      if (out.length >= MAX_CUSTOM_MODELS) break;
    }
    return out;
  }

  function cleanDeductionPatterns(value) {
    return isPlainObject(value) ? value : {};
  }

  function cleanBundle(raw) {
    const source = isPlainObject(raw) ? raw : {};
    return {
      preferences: cleanPreferences(source.preferences),
      custom_despacho_models: cleanCustomModels(source.custom_despacho_models),
      deduction_patterns: cleanDeductionPatterns(source.deduction_patterns),
    };
  }

  function hasAnyData(bundle) {
    const clean = cleanBundle(bundle);
    return Object.keys(clean.preferences).length > 0
      || clean.custom_despacho_models.length > 0
      || Object.keys(clean.deduction_patterns).length > 0;
  }

  function signature(bundle) {
    return stableStringify(cleanBundle(bundle));
  }

  function mergeByKey(remoteList, localList, keyName, maxItems) {
    const r = Array.isArray(remoteList) ? remoteList : [];
    const l = Array.isArray(localList) ? localList : [];
    const seen = new Set(r.map((item) => item?.[keyName]).filter(Boolean));
    const merged = [...r, ...l.filter((item) => item?.[keyName] && !seen.has(item[keyName]))];
    return typeof maxItems === 'number' ? merged.slice(0, maxItems) : merged;
  }

  function mergePreferences(localRaw, remoteRaw) {
    const local = cleanPreferences(localRaw);
    const remote = cleanPreferences(remoteRaw);
    if (!Object.keys(remote).length) return local;
    if (!Object.keys(local).length) return remote;
    return {
      ...local,
      ...remote,
      forwardShortcuts: mergeByKey(remote.forwardShortcuts, local.forwardShortcuts, 'shortcut', 15),
      uploadShortcuts: mergeByKey(remote.uploadShortcuts, local.uploadShortcuts, 'shortcut', 15),
      documentShortcuts: mergeByKey(remote.documentShortcuts, local.documentShortcuts, 'shortcut', 15),
      documentGroups: mergeByKey(remote.documentGroups, local.documentGroups, 'id', 10),
      despacho: { ...(isPlainObject(local.despacho) ? local.despacho : {}), ...(isPlainObject(remote.despacho) ? remote.despacho : {}) },
      despachoModelos: { ...(isPlainObject(local.despachoModelos) ? local.despachoModelos : {}), ...(isPlainObject(remote.despachoModelos) ? remote.despachoModelos : {}) },
      despachoDocumentos: { ...(isPlainObject(local.despachoDocumentos) ? local.despachoDocumentos : {}), ...(isPlainObject(remote.despachoDocumentos) ? remote.despachoDocumentos : {}) },
      hiddenSummaryBlocks: Array.from(new Set([
        ...(Array.isArray(remote.hiddenSummaryBlocks) ? remote.hiddenSummaryBlocks : []),
        ...(Array.isArray(local.hiddenSummaryBlocks) ? local.hiddenSummaryBlocks : []),
      ])),
    };
  }

  function mergeDeductionPatterns(localRaw, remoteRaw) {
    const local = cleanDeductionPatterns(localRaw);
    const remote = cleanDeductionPatterns(remoteRaw);
    if (!Object.keys(remote).length) return local;
    if (!Object.keys(local).length) return remote;
    const merged = { ...local, ...remote };
    if (isPlainObject(local.byCreditor) || isPlainObject(remote.byCreditor)) {
      merged.byCreditor = {
        ...(isPlainObject(local.byCreditor) ? local.byCreditor : {}),
        ...(isPlainObject(remote.byCreditor) ? remote.byCreditor : {}),
      };
    }
    if (isPlainObject(local.byCampusCreditor) || isPlainObject(remote.byCampusCreditor)) {
      merged.byCampusCreditor = {
        ...(isPlainObject(local.byCampusCreditor) ? local.byCampusCreditor : {}),
        ...(isPlainObject(remote.byCampusCreditor) ? remote.byCampusCreditor : {}),
      };
    }
    return merged;
  }

  // Primeira sincronização do mesmo usuário: une os dois lados sem perder personalizações (remoto prevalece em conflitos).
  function firstMerge(localRaw, remoteRaw) {
    const local = cleanBundle(localRaw);
    const remote = cleanBundle(remoteRaw);
    return {
      preferences: mergePreferences(local.preferences, remote.preferences),
      custom_despacho_models: mergeByKey(remote.custom_despacho_models, local.custom_despacho_models, 'id', MAX_CUSTOM_MODELS),
      deduction_patterns: mergeDeductionPatterns(local.deduction_patterns, remote.deduction_patterns),
    };
  }

  function createPreferencesSync({
    syncStorage,
    localStorage,
    getAccessToken,
    getUserId,
    fetchRest,
    now = () => Date.now(),
  }) {
    let running = null;
    let rerun = false;

    async function safeGet(storage, key) {
      if (!storage?.get) return undefined;
      try {
        const stored = await storage.get(key);
        return stored?.[key];
      } catch {
        return undefined;
      }
    }

    async function safeSet(storage, entries) {
      if (!storage?.set) return;
      await storage.set(entries);
    }

    async function safeRemove(storage, key) {
      if (!storage?.remove) return;
      try {
        await storage.remove(key);
      } catch {
        // Ignora falha pontual de remoção.
      }
    }

    async function readState() {
      const state = await safeGet(localStorage, STATE_KEY);
      return isPlainObject(state) ? state : {};
    }

    async function writeState(state) {
      await safeSet(localStorage, { [STATE_KEY]: state });
    }

    async function readOwner() {
      const owner = await safeGet(localStorage, OWNER_KEY);
      return typeof owner === 'string' && owner.trim() ? owner.trim() : null;
    }

    async function writeOwner(userId) {
      if (!userId) return;
      await safeSet(localStorage, { [OWNER_KEY]: userId });
    }

    async function readLocal() {
      const preferences = cleanPreferences(await safeGet(syncStorage, PREFERENCES_KEY));
      const syncModels = await safeGet(syncStorage, CUSTOM_MODELS_KEY);
      const localModels = Array.isArray(syncModels) ? syncModels : await safeGet(localStorage, CUSTOM_MODELS_KEY);
      const customModels = cleanCustomModels(localModels);
      const localPatterns = await safeGet(localStorage, DEDUCTION_PATTERNS_KEY);
      const deductionPatterns = cleanDeductionPatterns(
        isPlainObject(localPatterns) ? localPatterns : await safeGet(syncStorage, DEDUCTION_PATTERNS_KEY),
      );
      return {
        preferences,
        custom_despacho_models: customModels,
        deduction_patterns: deductionPatterns,
      };
    }

    async function applyLocal(bundle) {
      const clean = cleanBundle(bundle);

      if (Object.keys(clean.preferences).length > 0) {
        if (byteLength(clean.preferences) <= SYNC_STORAGE_MAX_BYTES) {
          await safeSet(syncStorage, { [PREFERENCES_KEY]: clean.preferences });
        }
      } else {
        await safeRemove(syncStorage, PREFERENCES_KEY);
      }

      if (clean.custom_despacho_models.length > 0) {
        if (byteLength(clean.custom_despacho_models) <= SYNC_STORAGE_MAX_BYTES && syncStorage?.set) {
          await safeSet(syncStorage, { [CUSTOM_MODELS_KEY]: clean.custom_despacho_models });
          await safeRemove(localStorage, CUSTOM_MODELS_KEY);
        } else {
          await safeSet(localStorage, { [CUSTOM_MODELS_KEY]: clean.custom_despacho_models });
          await safeRemove(syncStorage, CUSTOM_MODELS_KEY);
        }
      } else {
        await safeRemove(syncStorage, CUSTOM_MODELS_KEY);
        await safeRemove(localStorage, CUSTOM_MODELS_KEY);
      }

      if (Object.keys(clean.deduction_patterns).length > 0) {
        await safeSet(localStorage, { [DEDUCTION_PATTERNS_KEY]: clean.deduction_patterns });
        if (byteLength(clean.deduction_patterns) <= DEDUCTION_SYNC_MAX_BYTES && syncStorage?.set) {
          await safeSet(syncStorage, { [DEDUCTION_PATTERNS_KEY]: clean.deduction_patterns }).catch(() => undefined);
        } else {
          await safeRemove(syncStorage, DEDUCTION_PATTERNS_KEY);
        }
      } else {
        await safeRemove(localStorage, DEDUCTION_PATTERNS_KEY);
        await safeRemove(syncStorage, DEDUCTION_PATTERNS_KEY);
      }
    }

    async function readToken() {
      try {
        return (await getAccessToken()) || null;
      } catch {
        return null;
      }
    }

    async function readCurrentUserId() {
      if (typeof getUserId !== 'function') return null;
      try {
        const uid = await getUserId();
        return typeof uid === 'string' && uid.trim() ? uid.trim() : null;
      } catch {
        return null;
      }
    }

    async function readRemote(token) {
      const rows = await fetchRest(
        `${TABLE}?select=preferences,custom_despacho_models,deduction_patterns,updated_at&limit=1`,
        token,
      );
      const row = Array.isArray(rows) ? rows[0] : null;
      return row ? cleanBundle(row) : null;
    }

    async function pushRemote(token, bundle) {
      const clean = cleanBundle(bundle);
      if (
        byteLength(clean.preferences) > MAX_COLUMN_BYTES
        || byteLength(clean.custom_despacho_models) > MAX_COLUMN_BYTES
        || byteLength(clean.deduction_patterns) > MAX_COLUMN_BYTES
      ) {
        throw new Error('As preferências excedem o limite de sincronização do SIAGES.');
      }
      await fetchRest(`${TABLE}?on_conflict=tenant_id`, token, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(clean),
      });
    }

    async function run() {
      const token = await readToken();
      if (!token) return { ok: false, skipped: 'sem-sessao' };

      const currentUserId = await readCurrentUserId();
      const previousOwner = await readOwner();
      const switchedAccount = Boolean(previousOwner && currentUserId && previousOwner !== currentUserId);

      const state = switchedAccount ? {} : await readState();
      const local = await readLocal();
      const localSignature = signature(local);
      const remote = await readRemote(token);

      // Troca de usuário no mesmo perfil do Chrome: nunca envia dados residuais do usuário anterior para a nova conta.
      if (switchedAccount) {
        const target = remote || cleanBundle({});
        const targetSignature = signature(target);
        await writeOwner(currentUserId);
        await writeState({ signature: targetSignature, syncedAt: now() });
        if (targetSignature !== localSignature) await applyLocal(target);
        return { ok: true, pulled: targetSignature !== localSignature, pushed: false, accountSwitched: true };
      }

      if (!remote) {
        if (!hasAnyData(local)) {
          await writeOwner(currentUserId);
          await writeState({ signature: localSignature, syncedAt: now() });
          return { ok: true, skipped: 'sem-preferencias' };
        }
        await pushRemote(token, local);
        await writeOwner(currentUserId);
        await writeState({ signature: localSignature, syncedAt: now() });
        return { ok: true, pushed: true, pulled: false };
      }

      const remoteSignature = signature(remote);
      if (remoteSignature === localSignature) {
        await writeOwner(currentUserId);
        await writeState({ signature: localSignature, syncedAt: now() });
        return { ok: true, skipped: 'sem-alteracao' };
      }

      let next;
      if (!state.signature) next = firstMerge(local, remote);
      else if (localSignature !== state.signature) next = local;
      else next = remote;

      const nextSignature = signature(next);
      // Marca o estado antes de gravar para que o ouvinte de storage.onChanged não reenvie o que acabou de chegar.
      await writeOwner(currentUserId);
      await writeState({ signature: nextSignature, syncedAt: now() });
      if (nextSignature !== localSignature) await applyLocal(next);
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

  scope.SiagesPreferencesSync = {
    TABLE,
    PREFERENCES_KEY,
    CUSTOM_MODELS_KEY,
    DEDUCTION_PATTERNS_KEY,
    STATE_KEY,
    OWNER_KEY,
    PULL_INTERVAL_MS,
    cleanBundle,
    signature,
    firstMerge,
    createPreferencesSync,
  };
})(globalThis);
