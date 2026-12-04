# API Externa — MC Despachadoria Consultas

Documentação de integração para clientes contratantes da API. Acesso mediante contrato — a chave de API é fornecida pela MC Despachadoria já vinculada à conta que será debitada.

- **URL base:** `https://www.despachantesconsultas.com.br`
- **Autenticação:** header `X-API-Key: mcd_...` (ou `Authorization: Bearer mcd_...`)
- **Preço:** o mesmo da consulta no painel, debitado da conta vinculada à chave. Só é cobrado o que é entregue.
- **Formato:** requisição em JSON (`Content-Type: application/json`); resposta em **PDF** (`application/pdf`) ou JSON.

> ⚠️ Use a chave apenas **servidor a servidor**. Não chame a API a partir do navegador.

As demais consultas do catálogo seguem em `POST /api/v1/{serviço}` — a lista, com exemplo de cada uma, está na aba **Integração API** do painel.

## Emissão de ATPV-e (Intenção de Venda)

Emitir registra oficialmente o veículo como vendido no Detran. **É um ato irreversível.**

UFs atendidas e preço por emissão:

| UF | RJ | SP | MG | MS | GO | PR | RS | DF |
|---|---|---|---|---|---|---|---|---|
| R$ | 47,84 | 38,90 | 47,84 | 47,84 | 79,84 | 79,84 | 79,84 | 192,00 |

Contas com preço combinado pagam o preço combinado.

| Método | Rota | Descrição | Cobra? |
|---|---|---|---|
| `POST` | `/api/v1/dcr-atpve-rj` | Emitir ATPV-e do Rio de Janeiro | R$ 47,84 |
| `POST` | `/api/v1/dcr-atpve-df` | Emitir ATPV-e do Distrito Federal | R$ 192,00 |
| `POST` | `/api/v1/dcr-atpve-go` | Emitir ATPV-e de Goiás | R$ 79,84 |
| `POST` | `/api/v1/dcr-atpve-mg` | Emitir ATPV-e de Minas Gerais | R$ 47,84 |
| `POST` | `/api/v1/dcr-atpve-ms` | Emitir ATPV-e do Mato Grosso do Sul | R$ 47,84 |
| `POST` | `/api/v1/dcr-atpve-pr` | Emitir ATPV-e do Paraná | R$ 79,84 |
| `POST` | `/api/v1/dcr-atpve-rs` | Emitir ATPV-e do Rio Grande do Sul | R$ 79,84 |
| `POST` | `/api/v1/dcr-atpve-sp` | Emitir ATPV-e de São Paulo | R$ 38,90 |
| `GET` | `/api/v1/dcr-atpve/cep/:cep` | Endereço e `city_id` do município | Não |
| `POST` | `/api/v1/dcr-atpve/documento` | PDF para o vendedor assinar no gov.br (DF, GO, PR, RS) | Não |
| `GET` | `/api/v1/dcr-atpve` | Listar os pedidos (últimos 100) | Não |
| `GET` | `/api/v1/dcr-atpve/:queryId` | Status do pedido | Não |
| `GET` | `/api/v1/dcr-atpve/:queryId/pdf` | Baixar o ATPV-e (disponível por 7 dias) | Não |

### Campos da emissão

Obrigatórios em todas as UFs:

| Campo | Descrição |
|---|---|
| `confirmar` | `true` — confirma o ato irreversível |
| `placa`, `renavam` | Veículo |
| `ano_fabricacao`, `ano_modelo` | Anos do veículo |
| `vendedor_documento`, `vendedor_nome` | Proprietário atual (CPF ou CNPJ) |
| `comprador_documento`, `comprador_nome` | Comprador (CPF ou CNPJ) |
| `comprador_cep`, `comprador_rua`, `comprador_numero`, `comprador_bairro`, `comprador_cidade`, `comprador_uf` | Endereço do comprador |
| `comprador_city_id` | O `city_id` devolvido pela rota de CEP |
| `venda_data` | `dd/mm/aaaa` |
| `venda_valor` | Sem ponto, com vírgula: `"25000,00"` |

Conforme a UF:

| UF | Campos a mais |
|---|---|
| MG, MS, PR, SP | `odometro` |
| DF, GO, MG, RS, SP | `chassi` |
| DF, GO, RS | `marca`, `modelo` |
| PR | `crv_numero` |
| DF, PR, SP | `vendedor_email`, `comprador_email` |
| RS | `comprador_email` |
| DF, GO | `vendedor_rg`, `vendedor_orgao_expedidor`, `vendedor_cep`, `vendedor_rua`, `vendedor_numero`, `vendedor_bairro`, `vendedor_municipio`, `vendedor_uf_endereco` |
| DF | `vendedor_celular` |
| GO | `vendedor_estado_civil`, `comprador_rg`; opcionais: `vendedor_quadra`, `vendedor_lote` |
| PR | `local_assinatura` (cidade da assinatura; opcional, mas sem ele o documento sai incompleto) |
| DF, GO, MS, PR, RS, SP | `anexos` |

Opcional em qualquer UF: `comprador_complemento` (até 11 caracteres). `vendedor_email` e `comprador_email` também podem ser enviados em qualquer UF.

`anexos` é uma lista de até 8 arquivos `{ "nome": "crlv.pdf", "base64": "..." }` (PDF, JPG, PNG ou WEBP). Em DF, GO, PR e RS inclua o documento assinado pelo vendedor no gov.br. **O corpo inteiro da requisição não pode passar de 4 MB.**

### Exemplo

```javascript
const BASE = 'https://www.despachantesconsultas.com.br/api/v1';
const H = { 'X-API-Key': 'mcd_SUA_CHAVE', 'Content-Type': 'application/json' };

const cep = await (await fetch(`${BASE}/dcr-atpve/cep/20040020`, { headers: H })).json();

const res = await fetch(`${BASE}/dcr-atpve-rj`, {
  method: 'POST', headers: H,
  body: JSON.stringify({
    confirmar: true, placa: 'ABC1D23', renavam: '00000000000',
    ano_fabricacao: '2020', ano_modelo: '2021', crv_numero: '',
    vendedor_documento: '00000000000', vendedor_nome: 'NOME DO VENDEDOR', vendedor_email: 'vendedor@email.com',
    comprador_documento: '11111111111', comprador_nome: 'NOME DO COMPRADOR', comprador_email: 'comprador@email.com',
    comprador_cep: '20040020', comprador_rua: cep.logradouro, comprador_numero: '100', comprador_complemento: '',
    comprador_bairro: cep.bairro, comprador_cidade: cep.cidade, comprador_uf: cep.uf,
    comprador_city_id: cep.city_id,
    venda_data: '01/12/2026', venda_valor: '25000,00',
  }),
});

if ((res.headers.get('content-type') || '').includes('application/pdf')) {
  const pdf = Buffer.from(await res.arrayBuffer()); // emitido na hora
} else {
  const j = await res.json(); // { pending: true, queryId, ... } ou { error }
}
```

No RJ a resposta costuma trazer o PDF (a requisição pode levar até 2 minutos). Nas demais UFs a emissão passa por conferência no Detran e a resposta é `{ "success": true, "pending": true, "queryId": 123, "result": { "protocolo": 456, "mensagem": "..." } }`. Acompanhe por `GET /api/v1/dcr-atpve/123`:

| `status` | Significado |
|---|---|
| `aguardando` | Ainda em conferência (nada cobrado) |
| `emitido` | Cobrado; baixe em `/pdf` |
| `nao_emitido` | Recusado ou cancelado, com `motivo` |

Não reenvie um pedido sem antes conferir a lista.

## Cancelamento de ATPV-e (somente RJ)

`POST /api/v1/dcr-cancelamento-atpve` — R$ 130,00, cobrado só quando o cancelamento é confirmado.

```json
{ "confirmar": true, "uf": "RJ", "placa": "ABC1D23", "renavam": "00000000000",
  "numero_atpve": "000000000000", "numero_duda": "0000000000", "vendedor_documento": "00000000000" }
```

## CRLV-e Rio de Janeiro — CRLV 2 Rio Reemissão V3

`POST /api/v1/crlv-rj-reemissao-v3` — R$ 50,00, cobrado só quando o PDF é entregue. Só placa do **Rio de Janeiro**.

| Campo | Descrição |
|---|---|
| `placa` | Obrigatório. Formato `ABC1D23` (hífen e espaço são ignorados) |

Não há outros campos: a UF, o RENAVAM e o CPF/CNPJ não são enviados.

```javascript
const res = await fetch('https://www.despachantesconsultas.com.br/api/v1/crlv-rj-reemissao-v3', {
  method: 'POST',
  headers: { 'X-API-Key': 'mcd_SUA_CHAVE', 'Content-Type': 'application/json' },
  body: JSON.stringify({ placa: 'ABC1D23' }),
});

if ((res.headers.get('content-type') || '').includes('application/pdf')) {
  const pdf = Buffer.from(await res.arrayBuffer()); // CRLV-e em PDF
} else {
  const j = await res.json(); // { error }
}
```

A resposta é o PDF (`application/pdf`) e a requisição pode levar alguns minutos. Quando o CRLV da placa não é localizado, a resposta é `422` com o motivo (por exemplo, "Não foi possível localizar o CRLV para essa placa… Nada foi cobrado.") — **nada é cobrado**. Fornecedor fora do ar volta `502` ou `503`, também sem cobrança.

## Códigos de erro

| HTTP | Significado |
|---|---|
| `400` | Dados inválidos ou recusa (a mensagem detalha) |
| `401` | Chave ausente, inválida ou revogada |
| `402` | Saldo insuficiente |
| `403` | Conta bloqueada ou chave sem permissão |
| `404` | Serviço ou pedido não encontrado |
| `409` | Pedido repetido, ou PDF pedido antes de sair |
| `422` | O Detran ou o fornecedor recusou (ex.: CRLV não localizado) |
| `502` / `503` | Fornecedor ou Detran fora — tente mais tarde |

Corpo de erro: `{ "error": "mensagem em português" }`. Requisições com erro não são cobradas.

## Suporte

WhatsApp (22) 99995-1574 — contato@mcdespachadoria.com.br
