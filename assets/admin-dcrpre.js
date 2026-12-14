// Admin → Saldo DataCred pré-pago. A API não tem rota de saldo: o valor é ESTIMADO
// (saldo informado − custo de cada ATPV-e RJ entregue e cancelamento confirmado).
// A regra mora no server.js (saldoDataCredPre / registrarConsumoDataCredPre); aqui é só a tela.
// Usa fmt, fmtDate e toast do admin.html.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const brl = n => String(Number(n).toFixed(2)).replace('.', ',');
  const NOMES = { atpve: 'ATPV-e RJ entregue', cancelamento: 'Cancelamento de ATPV-e' };

  function montarSecao() {
    const sec = document.getElementById('section-dcrpre');
    if (!sec || sec.dataset.pronta) return;
    sec.dataset.pronta = '1';
    sec.innerHTML = `
      <div>
        <h2 class="text-xl font-bold text-gray-800">Saldo DataCred pré-pago</h2>
        <p class="text-sm text-gray-500">
          Conta pré-paga usada <strong>só na emissão de ATPV-e do RJ e no cancelamento de ATPV-e</strong>. A DataCred não tem rota de saldo,
          então o valor é <strong>estimado</strong>: o último saldo informado menos o custo de cada ATPV-e entregue e de cada cancelamento confirmado desde então.
          Abaixo do valor de alerta o WhatsApp do admin é avisado uma vez. Depois de recarregar, informe aqui o saldo do painel deles — isso rearma os avisos.
        </p>
      </div>
      <div id="dp-avisos" class="space-y-2"></div>
      <div class="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <div class="stat-card border-l-blue-500"><div class="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Saldo estimado</div>
          <div id="dp-saldo" class="text-2xl font-bold text-gray-800">—</div><div id="dp-saldo-base" class="text-xs text-gray-400 mt-0.5"></div></div>
        <div class="stat-card border-l-amber-500"><div class="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Gasto hoje</div>
          <div id="dp-hoje" class="text-2xl font-bold text-gray-800">—</div><div id="dp-hoje-n" class="text-xs text-gray-400 mt-0.5"></div></div>
        <div class="stat-card border-l-purple-500"><div class="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Gasto no mês</div>
          <div id="dp-mes" class="text-2xl font-bold text-gray-800">—</div><div id="dp-mes-n" class="text-xs text-gray-400 mt-0.5"></div></div>
        <div class="stat-card border-l-red-500"><div class="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Custos</div>
          <div id="dp-custos" class="text-sm font-bold text-gray-800">—</div><div id="dp-alerta" class="text-xs text-gray-400 mt-0.5"></div></div>
      </div>
      <div class="card">
        <div class="flex flex-wrap items-end gap-3">
          <div><label class="block text-xs font-semibold text-gray-600 mb-1">Saldo atual no painel deles (R$)</label>
            <input id="dp-input-saldo" type="text" inputmode="decimal" class="input-field w-44" placeholder="ex.: 500,00"></div>
          <div><label class="block text-xs font-semibold text-gray-600 mb-1">Avisar abaixo de (R$)</label>
            <input id="dp-input-alerta" type="text" inputmode="decimal" class="input-field w-44" placeholder="ex.: 200,00"></div>
          <button id="dp-salvar" class="btn-primary">💾 Salvar</button>
          <button id="dp-atualizar" class="btn-secondary">🔄 Atualizar</button>
          <a href="https://app.datacredconsultas.com.br" target="_blank" rel="noopener" class="text-sm text-blue-600 hover:underline ml-auto">Abrir painel da conta ↗</a>
        </div>
      </div>
      <div class="card p-0 overflow-hidden">
        <div class="px-4 py-3 border-b border-gray-100"><div class="font-semibold text-gray-700">Últimos consumos</div>
          <div class="text-xs text-gray-500">Só o que a DataCred cobrou de fato (ATPV-e pronto, cancelamento confirmado).</div></div>
        <div class="overflow-x-auto"><table class="w-full text-sm">
          <thead class="bg-gray-50 text-gray-500 text-xs uppercase"><tr>
            <th class="px-4 py-2 text-left">Quando</th><th class="px-4 py-2 text-left">Tipo</th><th class="px-4 py-2 text-left">Protocolo</th>
            <th class="px-4 py-2 text-left">Placa</th><th class="px-4 py-2 text-right">Custo</th></tr></thead>
          <tbody id="dp-tbody" class="divide-y divide-gray-50"></tbody></table></div>
      </div>`;
    document.getElementById('dp-salvar').onclick = salvar;
    document.getElementById('dp-atualizar').onclick = () => window.loadDcrPre();
  }

  window.loadDcrPre = async function () {
    montarSecao();
    try {
      const r = await fetch('/api/admin/dcrpre');
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Erro ao carregar o saldo da DataCred pré-paga.', 'error'); return; }
      const s = d.saldo, baixo = s.informado && s.saldoEstimado < s.alertaAbaixo;
      const el = document.getElementById('dp-saldo');
      el.textContent = s.informado ? fmt(s.saldoEstimado) : '—';
      el.className = `text-2xl font-bold ${(baixo || s.semSaldoEm) ? 'text-red-600' : 'text-gray-800'}`;
      document.getElementById('dp-saldo-base').textContent = s.informado
        ? `${fmt(s.saldoBase)} informado em ${fmtDate(s.baseEm)} − ${fmt(s.gastoDesdeBase)} em ${s.consultasDesdeBase} item(ns)`
        : 'Informe o saldo do painel deles';
      document.getElementById('dp-hoje').textContent = fmt(d.hoje);
      document.getElementById('dp-hoje-n').textContent = `${d.hojeN} cobrança(s)`;
      document.getElementById('dp-mes').textContent = fmt(d.mes);
      document.getElementById('dp-mes-n').textContent = `${d.mesN} cobrança(s)`;
      document.getElementById('dp-custos').innerHTML = `ATPV-e ${fmt(d.custos.atpve)}<br>Cancelamento ${fmt(d.custos.cancelamento)}`;
      document.getElementById('dp-alerta').textContent =
        `alerta abaixo de ${fmt(s.alertaAbaixo)}${s.alertaEnviadoEm ? ` (aviso enviado em ${fmtDate(s.alertaEnviadoEm)})` : ''}`;
      const inAlerta = document.getElementById('dp-input-alerta');
      if (document.activeElement !== inAlerta) inAlerta.value = brl(s.alertaAbaixo);

      const avisos = [];
      if (s.semSaldoEm) avisos.push(['red', `A DataCred respondeu "saldo insuficiente" em ${fmtDate(s.semSaldoEm)}. O ATPV-e do RJ e o cancelamento estão recusando clientes. Recarregue e informe o saldo novo aqui.`]);
      if (!d.chaveConfigurada) avisos.push(['red', 'DATACRED_PRE_API_KEY não está configurada no servidor — o RJ continua na conta antiga.']);
      else if (!d.ativa) avisos.push(['amber', `A conta pré-paga entra em uso em ${fmtDate(d.inicio)}.`]);
      if (!s.informado) avisos.push(['amber', 'Saldo ainda não informado: sem ele não há como estimar nem avisar. Digite o saldo do painel da DataCred e salve.']);
      if (baixo && !s.semSaldoEm) avisos.push(['amber', `Saldo estimado abaixo de ${fmt(s.alertaAbaixo)}. Recarregue e informe o saldo novo aqui.`]);
      const cor = { red: 'bg-red-50 border-red-200 text-red-800', amber: 'bg-amber-50 border-amber-200 text-amber-800' };
      document.getElementById('dp-avisos').innerHTML = avisos.map(([c, a]) =>
        `<div class="${cor[c]} border text-sm rounded-lg px-4 py-2">${c === 'red' ? '🚨' : '⚠️'} ${esc(a)}</div>`).join('');

      document.getElementById('dp-tbody').innerHTML = d.consumo.length ? d.consumo.map(c => `<tr>
          <td class="px-4 py-2 text-gray-600 whitespace-nowrap">${fmtDate(c.created_at)}</td>
          <td class="px-4 py-2">${esc(NOMES[c.tipo] || c.tipo)}</td>
          <td class="px-4 py-2 font-mono">${esc(c.ref_id)}</td>
          <td class="px-4 py-2 font-mono">${esc(c.placa || '—')}</td>
          <td class="px-4 py-2 text-right font-medium">${fmt(c.custo)}</td></tr>`).join('')
        : '<tr><td colspan="5" class="px-4 py-6 text-center text-gray-400">Nenhum consumo registrado ainda.</td></tr>';
    } catch { toast('Erro de conexão ao carregar o saldo da DataCred pré-paga.', 'error'); }
  };

  async function salvar() {
    const v = id => document.getElementById(id).value.trim();
    const num = x => x ? (x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : x) : undefined;
    const saldo = v('dp-input-saldo'), alertaAbaixo = v('dp-input-alerta');
    if (!saldo && !alertaAbaixo) { toast('Informe o saldo ou o valor do alerta.', 'error'); return; }
    try {
      const r = await fetch('/api/admin/dcrpre/saldo', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ saldo: num(saldo), alertaAbaixo: num(alertaAbaixo) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Erro ao salvar.', 'error'); return; }
      document.getElementById('dp-input-saldo').value = '';
      toast(saldo ? 'Saldo da DataCred pré-paga atualizado.' : 'Valor do alerta salvo.');
      window.loadDcrPre();
    } catch { toast('Erro de conexão.', 'error'); }
  }
})();
