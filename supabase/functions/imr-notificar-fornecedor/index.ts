import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type NotifyRequest = {
  competenciaId?: string;
  tipo?: 'convite' | 'pendencias';
  portalUrl?: string;
  recipientEmail?: string;
  recipientName?: string;
  customMessage?: string;
};

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Variável de ambiente ${name} não configurada.`);
  return value;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido.' }, 405);
  }

  try {
    const authHeader = request.headers.get('authorization') || '';
    const jwtMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!jwtMatch?.[1]) {
      return jsonResponse({ error: 'Sessão autenticada obrigatória.' }, 401);
    }

    const supabaseUrl = requireEnv('SUPABASE_URL');
    const anonKey = requireEnv('SUPABASE_ANON_KEY');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwtMatch[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser(jwtMatch[1]);
    if (userError || !userData?.user) {
      return jsonResponse({ error: 'Sessão inválida ou expirada.' }, 401);
    }
    const user = userData.user;

    const body = (await request.json()) as NotifyRequest;
    const competenciaId = String(body.competenciaId || '').trim();
    const tipo = body.tipo === 'pendencias' ? 'pendencias' : 'convite';
    const portalUrl = String(body.portalUrl || '').trim();
    const recipientEmail = String(body.recipientEmail || '').trim().toLowerCase();
    const recipientName = String(body.recipientName || '').trim() || recipientEmail;
    const customMessage = String(body.customMessage || '').trim();

    if (!competenciaId) return jsonResponse({ error: 'competenciaId é obrigatório.' }, 400);
    if (!/^https?:\/\/.+/.test(portalUrl)) {
      return jsonResponse({ error: 'Informe um link válido do portal para enviar ao fornecedor.' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return jsonResponse({ error: 'Informe um e-mail válido do destinatário.' }, 400);
    }

    // Valida acesso do usuário via RLS do próprio cliente autenticado
    const { data: comp, error: compErr } = await userClient
      .from('imr_competencias')
      .select(`
        id, ano, mes, prazo_entrega,
        contrato:imr_contratos ( contrato_numero, objeto, fornecedor_nome )
      `)
      .eq('id', competenciaId)
      .maybeSingle();

    if (compErr) throw compErr;
    if (!comp) {
      return jsonResponse({ error: 'Competência não encontrada ou sem permissão.' }, 404);
    }

    const { data: docs, error: docsErr } = await userClient
      .from('imr_competencia_documentos')
      .select('titulo, obrigatorio, formatos_aceitos, review_status, review_note')
      .eq('competencia_id', competenciaId)
      .order('sort_order', { ascending: true });
    if (docsErr) throw docsErr;

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const emailFrom = Deno.env.get('EMAIL_FROM');
    if (!resendApiKey || !emailFrom) {
      return jsonResponse(
        { error: 'Envio automático de e-mail não configurado neste ambiente (RESEND_API_KEY / EMAIL_FROM). Copie o link do portal e encaminhe manualmente.' },
        503,
      );
    }

    const emailReplyTo = Deno.env.get('EMAIL_REPLY_TO') || user.email || emailFrom;
    const contrato = Array.isArray(comp.contrato) ? comp.contrato[0] : comp.contrato;
    const compShort = `${String(comp.mes).padStart(2, '0')}/${comp.ano}`;
    const compLong = `${MONTH_NAMES[comp.mes - 1] || comp.mes}/${comp.ano}`;
    const prazoFormatted = comp.prazo_entrega
      ? `${comp.prazo_entrega.slice(8, 10)}/${comp.prazo_entrega.slice(5, 7)}/${comp.prazo_entrega.slice(0, 4)}`
      : 'conforme cronograma contratual';

    const docRows = (docs || []).filter((d) =>
      tipo === 'pendencias' ? d.review_status === 'rejeitado' : d.review_status !== 'nao_se_aplica',
    );

    const listHtml = docRows
      .map((d) => {
        const note = tipo === 'pendencias' && d.review_note
          ? `<div style="margin-top:4px;color:#b91c1c;font-size:12px"><strong>Ajuste solicitado:</strong> ${escapeHtml(d.review_note)}</div>`
          : '';
        return `<li style="margin-bottom:8px">
          <strong>${escapeHtml(d.titulo)}</strong> ${d.obrigatorio ? '<span style="color:#1565c0">(Obrigatório)</span>' : '(Opcional)'}
          ${note}
        </li>`;
      })
      .join('');

    const isPendencia = tipo === 'pendencias';
    const subject = isPendencia
      ? `[Ajuste Solicitado] Documentação IMR ${compShort} — Contrato ${contrato?.contrato_numero || ''}`
      : `Envio de Documentação Mensal (IMR ${compShort}) — Contrato ${contrato?.contrato_numero || ''} — IFRN`;

    const customBlock = customMessage
      ? `<div style="margin:16px 0;padding:14px 16px;background:#fffbeb;border-left:4px solid #d97706;border-radius:6px;color:#92400e;font-size:14px;white-space:pre-line">${escapeHtml(customMessage)}</div>`
      : '';

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#f6f9fd;color:#1b2b3a">
  <div style="max-width:640px;margin:28px auto;background:#ffffff;border-radius:12px;border:1px solid #dde6f0;overflow:hidden">
    <div style="background:${isPendencia ? '#9a5c00' : '#1976d2'};padding:24px 28px;color:#ffffff">
      <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;opacity:.85;font-weight:700">IFRN · Gestão e Fiscalização de Contratos</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700">${isPendencia ? 'Ajustes Solicitados na Documentação IMR' : 'Solicitação de Documentação Mensal (IMR)'}</h1>
      <p style="margin:4px 0 0;font-size:13px;opacity:.9">Competência ${escapeHtml(compLong)} · Contrato ${escapeHtml(contrato?.contrato_numero || '')}</p>
    </div>
    <div style="padding:28px">
      <p style="margin:0 0 14px;font-size:15px">Prezado(a) <strong>${escapeHtml(recipientName)}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155">
        ${
          isPendencia
            ? `A fiscalização do contrato <strong>${escapeHtml(contrato?.contrato_numero || '')}</strong> (${escapeHtml(contrato?.fornecedor_nome || '')}) solicitou correção nos documentos abaixo referentes à competência <strong>${escapeHtml(compShort)}</strong>.`
            : `Solicitamos o envio dos documentos mensais da competência <strong>${escapeHtml(compShort)}</strong> referentes ao contrato <strong>${escapeHtml(contrato?.contrato_numero || '')}</strong> (${escapeHtml(contrato?.fornecedor_nome || '')}) até <strong>${escapeHtml(prazoFormatted)}</strong>.`
        }
      </p>
      ${customBlock}
      <div style="background:#f6f9fd;border:1px solid #dde6f0;border-radius:8px;padding:16px 20px;margin:18px 0">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#1976d2;margin-bottom:10px">
          ${isPendencia ? 'Itens que precisam de reenvio' : 'Checklist de documentos'}
        </div>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.5">${listHtml}</ul>
      </div>
      <div style="text-align:center;margin:26px 0">
        <a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:#1976d2;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px">
          Acessar Portal de Envio do Fornecedor
        </a>
      </div>
      <p style="margin:0;font-size:12px;color:#5b6b7b">
        Caso o botão não abra, copie e cole este link no navegador:<br>
        <span style="word-break:break-all;color:#1976d2">${escapeHtml(portalUrl)}</span>
      </p>
    </div>
  </div>
</body>
</html>`;

    const resendResp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [recipientEmail],
        reply_to: emailReplyTo,
        subject,
        html,
      }),
    });

    if (!resendResp.ok) {
      const errText = await resendResp.text().catch(() => '');
      return jsonResponse(
        { error: `Falha ao enviar e-mail via Resend (HTTP ${resendResp.status}): ${errText.slice(0, 240)}` },
        502,
      );
    }

    const serviceClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await serviceClient.from('imr_documento_eventos').insert({
      competencia_id: competenciaId,
      documento_id: null,
      event_type: 'notificacao_email',
      actor_type: 'fiscal',
      actor_email: user.email || null,
      actor_user_id: user.id,
      payload: {
        tipo,
        recipient_email: recipientEmail,
        recipient_name: recipientName,
        itens_listados: docRows.length,
      },
    });

    return jsonResponse({ ok: true, sentTo: recipientEmail });
  } catch (error) {
    console.error('[imr-notificar-fornecedor] Erro:', error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : 'Erro ao notificar fornecedor.' },
      500,
    );
  }
});
