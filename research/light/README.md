# Light e Americanas | teste de transferência

[Comparação interativa](https://the-silent-fund.vercel.app/?caso=comparar) · [Grafo da Light](https://the-silent-fund.vercel.app/?caso=light)

A Light informou em [11 de abril de 2023](https://api.mziq.com/mzfilemanager/v2/d/50b51302-4c48-4351-b296-bfcbe65fd70a/7d0a2d44-a646-c269-71cd-32a0417b45f0) que o grupo pediu proteção cautelar. Usamos o fechamento de 10 de abril até 18 de abril, seis pregões como na Americanas. O pedido já havia sido protocolado e o mercado podia antecipar dificuldades. O teste mede exposição condicional ao choque, sem prever o anúncio. A recuperação judicial de maio é outro marco.

## Reprodução

Com as dependências pnpm e Python 3.11+, rode `python3 research/americanas/build.py` na raiz para recalcular ambos os casos com os arquivos congelados, depois `node research/americanas/verify.cjs` com Chromium instalado. Para coletar novamente, rode antes `python3 research/americanas/collect.py --light`. A coleta reutiliza os ZIPs em test-results/light quando presentes. Fontes e SHA-256 dos arquivos consultados seguem abaixo.

- [CDA março](https://dados.cvm.gov.br/dados/FI/DOC/CDA/DADOS/cda_fi_202303.zip) 21e3bde6110d7f43f103c73f5b2b27ca610fc7585e4bac1ae41a99b8a92e465c
- [Entregas de 2023](https://dados.cvm.gov.br/dados/FI/DOC/ENTREGA/DADOS/HIST/fi_entrega_documento_2023.zip) 4d654a185d9193b622c572be4088783fd92f60c5a2e6dad203e5789e09c904a9
- [Cotas de abril](https://dados.cvm.gov.br/dados/FI/DOC/INF_DIARIO/DADOS/inf_diario_fi_202304.zip) 27f011e92ffaa389281107ab3df355f4eaedb00b291ac44c262e97f678a18b7c

Usamos PL positivo, entrega ativa única e sigilo encerrado até 10/04. O bloco 4 usa ISIN de debêntures BRLIGHDB, BRLGERDB e BRLIGTDB. O bloco 6 usa os CNPJs do comunicado para Light S.A., Light SESA e Light Energia. Conferimos 11 linhas do bloco 6 com SILO v2 funds/debentures por CNPJ e valor, incluindo registros fora do corte. A reconstrução usa a CVM. Das 467 carteiras com dívida identificada antes dos filtros, 64 têm exposição direta elegível. O bloco 2 permite seguir uma camada de cotas. Excluímos do ranking posições visíveis em LIGT3. Não há garantia da data de publicação nem cobertura de toda a dívida. Em 23 fundos as posições brutas em cotas superam o PL. Mantivemos os mesmos critérios da Americanas.

## Leitura

O motor, parâmetros de 2023, semente 42, choque no primeiro passo, horizonte de 12 passos, ordem de CNPJ e cálculo de exposição são os mesmos da [Americanas](../americanas/README.md). O retorno simples da cota é usado apenas na avaliação. Os 100 primeiros de cada lista são escolhidos antes de remover retornos ausentes. O CSV comparacao contém os dias do mês, a lista de 50, 100 ou 200, perdas estritamente acima de 1%, mediana, correlação de Spearman e interseção com os N menores retornos observados. As últimas colunas mostram o empate no corte, vagas, extremos e esperança da interseção com desempate uniforme e contagens de retornos negativos. A janela de 3 a 10 de abril é apenas um diagnóstico anterior ao evento.

Na lista de 100 da Light houve empate em perdas acima de 1% (uma) e em retornos negativos (três de oito). Os 41 menores retornos encontrados pelo grafo contra 23 pelo motor incluem retornos positivos. O motor empatou 263 nomes para 33 vagas. A interseção poderia variar entre 13 e 46. A lista de 50 evita o empate no corte e encontra 11 dos 50 menores retornos pelo grafo contra 8 pelo motor. Não há evidência suficiente para generalizar a vantagem em perdas severas.
