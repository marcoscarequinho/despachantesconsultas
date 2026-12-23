// Consulta repetida em 30 dias (dono, 22/12/2026): a mesma consulta que já saiu
// com sucesso volta guardada — sem chamar o fornecedor e sem cobrar ninguém, nem
// outro cliente. Vale para todas as APIs (/api/query, /api/query-v2,
// /api/query-v3, API de chave, "pague só esta consulta" e @consultar).
// Ficam de fora: o que executa ato ou gera documento (ATPV-e, comunicação de
// venda, cancelamentos, assinaturas, contratos) e o que fica pendente.
//
// A chave inclui a marca do parceiro: os PDFs saem com o nome dele, então o
// guardado de um parceiro não pode ir para cliente de outro nem da MC.
const crypto = require('crypto');

const DIAS = 30;
const ENTRADAS = new Set(['placa', 'placa_renavam', 'placa_renavam_cpf', 'chassi', 'motor', 'cpfcnpj',
  'cnpj', 'valida_crv', 'veiculos_documento', 'antt_ciot', 'antt_regularidade', 'prf_infracoes']);
const GRUPOS_FORA = new Set(['Comunicação Venda', 'CRLV-e Agendado']);
const ENTRADAS_FORA = new Set(['dc_comunicado_venda', 'dc_cancelar_comunicado_venda']);

// Numero ATPVe v2/v3 tem o cache próprio (atpve_numero_cache) e fica de fora.
function guardavel(service, idsFora = []) {
  if (!service || service.unavailable || service.adminOnly) return false;
  if (GRUPOS_FORA.has(service.group) || idsFora.includes(service.id)) return false;
  // Catálogo da Infosimples (v3) não tem inputType: são todas consultas.
  if (!service.inputType) return Array.isArray(service.params);
  if (ENTRADAS_FORA.has(service.inputType)) return false;
  return ENTRADAS.has(service.inputType) || /^(dc_|cnh_|debito_)/.test(service.inputType);
}

function chaveDe(serviceId, params, marca) {
  const norm = {};
  for (const k of Object.keys(params || {}).sort()) {
    const v = params[k];
    if (k === 'completarDados' || v === undefined || v === null || v === '') continue;
    norm[k] = typeof v === 'object' ? v : String(v).toUpperCase().replace(/[\s.\-/]/g, '');
  }
  if (!Object.keys(norm).length) return null;
  return crypto.createHash('sha256').update(`${serviceId}|${marca || ''}|${JSON.stringify(norm)}`).digest('hex');
}

const texto = v => (v === null || v === undefined || typeof v === 'string') ? v : JSON.stringify(v);
const novoToken = () => crypto.randomBytes(32).toString('hex');

function criarConsultaCache({ pool, marcaDoUsuario }) {
  async function criarTabela() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS consulta_cache (
        chave        VARCHAR(64) PRIMARY KEY,
        service_id   VARCHAR(120) NOT NULL,
        service_name TEXT,
        params       TEXT,
        result_type  VARCHAR(10),
        result_data  TEXT,
        resposta     TEXT,
        pdf_data     TEXT,
        arquivo      TEXT,
        anexos       TEXT,
        created_at   TIMESTAMPTZ DEFAULT NOW()
      );
    `);
  }

  const chaveDoUsuario = async (userId, serviceId, params) =>
    chaveDe(serviceId, params, (await marcaDoUsuario(userId).catch(() => null))?.nome);

  // Resultado guardado para este pedido, ou null (erro no banco = consulta normal).
  async function buscar(userId, serviceId, params) {
    try {
      const chave = await chaveDoUsuario(userId, serviceId, params);
      if (!chave) return null;
      const { rows: [c] } = await pool.query(
        `SELECT * FROM consulta_cache WHERE chave=$1 AND created_at > NOW() - make_interval(days => $2)`, [chave, DIAS]);
      return c || null;
    } catch (e) {
      console.error('[consulta-cache] erro ao ler:', e.message);
      return null;
    }
  }

  // Grava no histórico deste cliente (R$ 0,00, sem transação) e responde como a
  // consulta original responderia.
  async function entregar(userId, c, res) {
    const q = (await pool.query(
      `INSERT INTO queries (user_id, service_id, service_name, params, status, amount, result_type, result_data)
       VALUES ($1,$2,$3,$4,'success',0,$5,$6) RETURNING id`,
      [userId, c.service_id, c.service_name, c.params, c.result_type, c.result_data])).rows[0];

    const tokens = JSON.parse(c.anexos || '[]').map(a => ({ antigo: a.token, novo: novoToken(), dados: a.dados }));
    const trocar = s => tokens.reduce((t, a) => t.split(a.antigo).join(a.novo), s);
    const expira = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    for (const a of tokens) {
      let dados = a.dados;
      // Página HTML (ex.: Portal SENATRAN) traz o link de outro anexo dentro dela.
      if (c.result_type === 'html') {
        const buf = Buffer.from(dados, 'base64');
        if (buf.slice(0, 4).toString('latin1') !== '%PDF')
          dados = Buffer.from(trocar(buf.toString('utf8')), 'utf8').toString('base64');
      }
      await pool.query(`INSERT INTO pdf_cache (query_id, user_id, token, pdf_data, expires_at) VALUES ($1,$2,$3,$4,$5)`,
        [q.id, userId, a.novo, dados, expira]);
    }

    if (c.pdf_data) {
      res.setHeader('Content-Type', 'application/pdf');
      if (c.arquivo) res.setHeader('Content-Disposition', c.arquivo);
      res.send(Buffer.from(c.pdf_data, 'base64'));
      return { pdf: Buffer.from(c.pdf_data, 'base64'), queryId: q.id };
    }
    const corpo = JSON.parse(trocar(c.resposta));
    corpo.charged = 0;
    if (corpo.queryId) corpo.queryId = q.id;
    res.json(corpo);
    return { pdf: null, queryId: q.id };
  }

  async function guardar(userId, inicio, serviceId, chaves, saida) {
    const q = (await pool.query(
      `SELECT id, service_id, service_name, params, result_type, result_data FROM queries
        WHERE user_id=$1 AND service_id=$2 AND status='success' AND created_at >= $3 ORDER BY id DESC LIMIT 1`,
      [userId, serviceId, inicio])).rows[0];
    if (!q) return;
    const anexos = (await pool.query('SELECT token, pdf_data FROM pdf_cache WHERE query_id=$1 ORDER BY id', [q.id])).rows
      .map(a => ({ token: a.token, dados: a.pdf_data }));
    for (const chave of chaves) {
      await pool.query(
        `INSERT INTO consulta_cache (chave, service_id, service_name, params, result_type, result_data, resposta, pdf_data, arquivo, anexos)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (chave) DO UPDATE SET service_id=EXCLUDED.service_id, service_name=EXCLUDED.service_name,
           params=EXCLUDED.params, result_type=EXCLUDED.result_type, result_data=EXCLUDED.result_data,
           resposta=EXCLUDED.resposta, pdf_data=EXCLUDED.pdf_data, arquivo=EXCLUDED.arquivo,
           anexos=EXCLUDED.anexos, created_at=NOW()`,
        [chave, q.service_id, q.service_name, texto(q.params), q.result_type, texto(q.result_data),
         saida.pdf ? null : JSON.stringify(saida.json), saida.pdf ? saida.pdf.toString('base64') : null,
         saida.arquivo || null, JSON.stringify(anexos)]);
    }
  }

  // Roda a consulta segurando a resposta até o resultado estar guardado (na
  // Vercel, trabalho depois da resposta pode não terminar). `apelido` é o pedido
  // original do @consultar quando o robô completa os dados antes de consultar.
  async function rodarEGuardar(userId, serviceId, params, res, executar, apelido) {
    let inicio = null, chaves = [];
    try {
      inicio = (await pool.query('SELECT NOW() AS t')).rows[0].t;
      chaves = [await chaveDoUsuario(userId, serviceId, params)];
      if (apelido) chaves.push(await chaveDoUsuario(userId, apelido.serviceId, apelido.params));
      chaves = chaves.filter(Boolean);
    } catch (e) {
      console.error('[consulta-cache] erro ao preparar:', e.message);
    }
    if (!chaves.length) return executar();

    const original = { status: res.status, json: res.json, send: res.send, setHeader: res.setHeader };
    let status = 200, saida = null, arquivo = null;
    res.status = function (c) { status = c; return original.status.call(this, c); };
    res.setHeader = function (k, v) {
      if (String(k).toLowerCase() === 'content-disposition') arquivo = v;
      return original.setHeader.call(this, k, v);
    };
    res.json = function (b) { saida = { json: b }; return this; };
    res.send = function (b) { saida = Buffer.isBuffer(b) ? { pdf: b } : { corpo: b }; return this; };
    try {
      await executar();
    } finally {
      Object.assign(res, original);
    }
    if (!saida) return;
    const ok = status < 400 && (saida.pdf || (saida.json && saida.json.success !== false && !saida.json.pending && !saida.json.error));
    if (ok) await guardar(userId, inicio, serviceId, chaves, { ...saida, arquivo })
      .catch(e => console.error(`[consulta-cache] erro ao guardar (${serviceId}):`, e.message));
    if (saida.pdf) return res.send(saida.pdf);
    if ('json' in saida) return res.json(saida.json);
    return res.send(saida.corpo);
  }

  const limpar = () => pool.query(`DELETE FROM consulta_cache WHERE created_at < NOW() - make_interval(days => $1)`, [DIAS]);

  return { criarTabela, buscar, entregar, rodarEGuardar, limpar, DIAS };
}

module.exports = { criarConsultaCache, guardavel, chaveDe };
