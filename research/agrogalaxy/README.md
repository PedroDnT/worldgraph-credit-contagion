# AgroGalaxy | exposição a CRAs em setembro de 2024

[Explorar o caso](https://the-silent-fund.vercel.app/?caso=agrogalaxy) · [Comparar três crises](https://the-silent-fund.vercel.app/?caso=comparar)

A companhia [protocolou o pedido de recuperação judicial em 18/09/2024](https://api.mziq.com/mzfilemanager/v2/d/4594750a-94b7-4fcb-bbbc-514e4d1295e3/b8fbdba8-e3b1-8222-7eaf-6a305cfd50e9). O estudo compara a cota patrimonial de 17 a 25/09, seis pregões. O cenário é um choque de inadimplência no passo 1. A recuperação judicial e a perda integral são eventos distintos.

## Reconstrução

1. Os informes de CRA de julho identificam os devedores AgroGalaxy Participações e Agro 100, integrante do [grupo em recuperação](https://api.mziq.com/mzfilemanager/v2/d/4594750a-94b7-4fcb-bbbc-514e4d1295e3/3f19ebf0-d02f-a522-8c3e-b5c4edca4256?origin=2). Selecionamos séries com devedor único e cruzamos securitizadora, emissão, série e código informado na carteira. A [ANBIMA](https://data.anbima.com.br/ferramentas/calculadora/certificado-de-recebiveis/CRA022009KI?ativo=certificado-de-recebiveis) liga BRVERTCRA344 a CRA022009KI. As séries Opea são CRA0220033A, CRA0220033B e CRA022007VF. Excluímos registros sem código conciliado, fianças e risco apenas de originação.
2. JGP Crédito, EXES Araguaia e Kijani Asatala aparecem nos informes trimestrais de junho da CVM. Cada posição é dividida pelo PL do mesmo mês. Usamos os pesos de junho com as participações dos cotistas no CDA de agosto. Essa defasagem e eventuais alterações de carteira limitam o teste. Exigimos entrega até 17/09, CDA ativo único e fim do sigilo até o corte. Não há garantia da data efetiva de publicação dos arquivos históricos revisados.
3. No bloco 6 do CDA da Capitânia o código não aparece. O único CRA da VERT no informe de julho com vencimento em 17/09/2027 tem CDI como referência. O SILO v2 confirma CNPJ do fundo, tipo, vencimento e valor de R$ 12.747.902,88. A atribuição da série continua inferida. A análise de sensibilidade exclui essa posição e seis cotistas. Quatro outros fundos com cotas do [FIAGRO Fornecedores](https://vipfiles.valor.com.br/BDEmpresas/b0b48b35-bfa2-4003-9532-1ea6b53366d5.pdf) aparecem à parte. A cessão de recebíveis não identifica a dívida direta da companhia.
4. Mantivemos o motor e os parâmetros de 2023, semente 42 e 12 passos. Cada CRA identifica uma ligação de dívida, sem acrescentar uma rodada de propagação. A exposição via cotas usa uma camada. Três FIAGROs são intermediários com rentabilidade patrimonial mensal separada. A lista diária inclui 20 fundos com cotas disponíveis. Não usamos preços em bolsa, imputação de cota ou retornos para construir os pesos.

## Avaliação

O teste original dos 100 primeiros continua disponível para Americanas e Light. Na amostra menor uma lista de 100 seria inviável. O recorte exploratório comum de cinco usa CNPJ crescente para desempate. Cada linha de comparacao.csv inclui os cinco CNPJs, os acertos e seus extremos sob outros desempates no corte. As listas usam proporções distintas de cada universo e os fundos compartilham ativos. Dois acertos em cinco na AgroGalaxy, contra um do motor, são evidência descritiva. A exposição direta também acertou dois, com 19 empates para quatro vagas. Na análise sem inferência o motor empata todos os 13 fundos em zero. A rentabilidade de um fundo depende também das demais posições.

## Reprodução

Com Python 3.11+, pnpm e Chromium, rode na raiz:

```sh
pnpm install --frozen-lockfile
python3 research/americanas/build.py
node research/americanas/verify.cjs
```

O arquivo inputs.json guarda os dados congelados, datas, séries e URLs com SHA-256. Para atualizar a coleta, rode antes `python3 research/agrogalaxy/collect.py`. Os arquivos brutos são reutilizados em test-results/agro. Os CSVs de posições e retornos separam pesos, efeito simulado em pontos e retorno observado em percentual.
