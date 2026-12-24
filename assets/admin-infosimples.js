// Admin → Saldo Infosimples (24/12/2026). O saldo é o real, lido da API da
// Infosimples (conferirSaldoInfosimples no server.js) ao abrir a tela, depois
// de cada consulta e no cron de 15 em 15 minutos. O custo de cada consulta é o
// preço que a própria Infosimples informa na resposta. Usa fmt, fmtDate e
// toast do admin.html.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const brl = n => String(Number(n).toFixed(2)).replace('.', ',');

  function montarSecao() {
    const sec = document.getElementById('section-infosimples');
    if (!sec || sec.dataset.pronta) return;
    sec.dataset.pronta = '1';
    const card = (id, titulo, cor) => `
        <div class="stat-card ${cor}">
          <div class="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">${titulo}</div>
          <div id="inf-${id}" class="text-2xl font-bold text-gray-800">—</div>
          <div id="inf-${id}-sub" class="text-xs text-gray-400 mt-0.5"></div>
        </div>`;
    sec.innerHTML = `
      <div>
        <h2 class="text-xl font-bold text-gray-800">Saldo Infosimples</h2>
        <p class="text-sm text-gray-500">
          O saldo abaixo é o <strong>valor real</strong> da conta, lido agora. Abaixo do valor de alerta o WhatsApp do
          admin é avisado uma vez, e também quando a Infosimples recusar por falta de saldo ou conta bloqueada.
        </p>
      </div>
      <div id="inf-avisos" class="space-y-2"></div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        ${card('saldo', 'Saldo na Infosimples', 'border-l-blue-500')}
        ${card('hoje', 'Gasto hoje', 'border-l-amber-500')}
        ${card('mes', 'Gasto no mês', 'border-l-purple-500')}
      </div>
      <div class="card">
        <div class="flex flex-wrap items-end gap-3">
          <div>
            <label class="block text-xs font-semibold text-gray-600 mb-1">Avisar abaixo de (R$)</label>
            <input id="inf-input-alerta" type="text" inputmode="decimal" class="input-field w-44" placeholder="ex.: 20,00">
          </div>
          <button id="inf-salvar" class="btn-primary">💾 Salvar alerta</button>
          <button id="inf-atualizar" class="btn-secondary">🔄 Atualizar</button>
        </div>
      </div>
      <div class="card p-0 overflow-hidden">
        <div class="px-4 py-3 border-b border-gray-100">
          <div class="font-semibold text-gray-700">Últimas consultas</div>
          <div class="text-xs text-gray-500">Contam a partir da criação desta tela.</div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                <th class="px-4 py-2 text-left">Quando</th>
                <th class="px-4 py-2 text-left">Cliente</th>
                <th class="px-4 py-2 text-left">Consulta</th>
                <th class="px-4 py-2 text-right">Cobrado</th>
                <th class="px-4 py-2 text-right">Custo</th>
              </tr>
            </thead>
            <tbody id="inf-tbody" class="divide-y divide-gray-50"></tbody>
          </table>
        </div>
      </div>`;
    document.getElementById('inf-salvar').onclick = salvar;
    document.getElementById('inf-atualizar').onclick = () => window.loadInfosimples();
  }

  window.loadInfosimples = async function () {
    montarSecao();
    try {
      const r = await fetch('/api/admin/infosimples');
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Erro ao carregar o saldo da Infosimples.', 'error'); return; }
      const texto = (id, v) => { document.getElementById(id).textContent = v; };
      const baixo = d.saldo != null && d.saldo < d.alertaAbaixo;
      texto('inf-saldo', d.saldo != null ? fmt(d.saldo) : '—');
      document.getElementById('inf-saldo').className = `text-2xl font-bold ${baixo ? 'text-red-600' : 'text-gray-800'}`;
      texto('inf-saldo-sub', d.saldo != null ? `lido ${d.erroLeitura ? 'por último ' : ''}em ${fmtDate(d.lidoEm)}` : 'sem leitura');
      for (const k of ['hoje', 'mes']) {
        texto(`inf-${k}`, fmt(d[k].custo));
        texto(`inf-${k}-sub`, `${d[k].n} consulta(s) · cobrado ${fmt(d[k].receita)}`);
      }
      const input = document.getElementById('inf-input-alerta');
      if (document.activeElement !== input) input.value = brl(d.alertaAbaixo);

      const avisos = [];
      if (d.erroLeitura) avisos.push(['red', `Não consegui ler o saldo agora: ${d.erroLeitura}`]);
      if (d.ultimoErro) avisos.push(['red', `A Infosimples está recusando consultas desde ${fmtDate(d.erroEm)}: ${d.ultimoErro} (o aviso some quando uma consulta voltar a sair).`]);
      if (baixo) avisos.push(['amber', `Saldo abaixo de ${fmt(d.alertaAbaixo)}${d.alertaEnviadoEm ? ` (aviso enviado em ${fmtDate(d.alertaEnviadoEm)})` : ''}. Adicione saldo no painel da Infosimples.`]);
      const cor = { red: 'bg-red-50 border-red-200 text-red-800', amber: 'bg-amber-50 border-amber-200 text-amber-800' };
      document.getElementById('inf-avisos').innerHTML = avisos.map(([c, a]) =>
        `<div class="${cor[c]} border text-sm rounded-lg px-4 py-2">${c === 'red' ? '🚨' : '⚠️'} ${esc(a)}</div>`).join('');

      document.getElementById('inf-tbody').innerHTML = d.consultas.length ? d.consultas.map(c => `<tr>
          <td class="px-4 py-2 text-gray-600 whitespace-nowrap">${fmtDate(c.created_at)}</td>
          <td class="px-4 py-2">${esc(c.cliente || c.email || '—')}</td>
          <td class="px-4 py-2">${esc(c.servico)}</td>
          <td class="px-4 py-2 text-right">${fmt(c.cobrado)}</td>
          <td class="px-4 py-2 text-right font-medium">${fmt(c.custo)}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="px-4 py-6 text-center text-gray-400">Nenhuma consulta ainda.</td></tr>';
    } catch { toast('Erro de conexão ao carregar o saldo da Infosimples.', 'error'); }
  };

  async function salvar() {
    const v = document.getElementById('inf-input-alerta').value.trim();
    const num = v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v;
    if (!num) { toast('Informe o valor do alerta.', 'error'); return; }
    try {
      const r = await fetch('/api/admin/infosimples/alerta', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertaAbaixo: num }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Erro ao salvar.', 'error'); return; }
      toast('Alerta salvo.', 'success');
      window.loadInfosimples();
    } catch { toast('Erro de conexão ao salvar.', 'error'); }
  }
})();
