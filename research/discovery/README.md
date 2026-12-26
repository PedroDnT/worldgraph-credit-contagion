# Exposição indireta em várias camadas

A busca mede a exposição que aparece da segunda camada de cotas em diante, usando os títulos já identificados nos estudos de Americanas, Light e AgroGalaxy.

1. Partimos dos credores identificados e seguimos até três posições em cotas. A junção usa CNPJs, patrimônio positivo, entrega ativa única e data de fim de sigilo anterior ou igual ao corte de cada crise. Subclasses identificadas ficam fora da junção por CNPJ.
2. Multiplicamos os pesos das cotas pelo peso do título no fundo final. Somamos caminhos distintos e descartamos ciclos. A comparação mantém a exposição direta e de uma camada como referência.
3. Ordenamos os casos pela exposição adicional filtrada. Ela exclui caminhos com título inferido, exposição direta terminal acima do patrimônio ou posições públicas brutas em cotas acima do patrimônio. Fundos com posição identificada em ações do emissor ficam fora da lista.
4. Depois de fechar a lista, juntamos os retornos patrimoniais na janela original. Avaliamos os cortes de 10, 25 e 50 pontos-base e contamos também os selecionados sem cota disponível.

## Resultado nos três eventos

| Crise | Fundos com exposição adicional | Desses, fora do alcance de uma camada | Com pelo menos 10 pb filtrados | Com 10 pb e cota disponível | Quedas acima de 1% nesse grupo |
|---|---:|---:|---:|---:|---:|
| Americanas | 2.099 | 1.715 | 7 | 6 | 0 |
| Light | 67 | 60 | 0 | 0 | 0 |
| AgroGalaxy | 315 | 314 | 1 | 1 | 1 |

Cinco dos sete casos materiais da Americanas ficaram fora da busca de uma camada. No corte de 25 pb, sobra o Terra Nova IMA-B, com 27,75 pb adicionais e cerca de 0,98 pb já identificados. No corte de 50 pb, a lista fica vazia.

### Santa Fé Agro Hedge na AgroGalaxy

O fundo **Santa Fé Agro Hedge FIF – CIC**, CNPJ `46.700.337/0001-02`, investia em outro veículo do grupo, CNPJ `46.700.301/0001-29`. Esse veículo investia nos FIAGROs JGP Crédito e EXES Araguaia, ambos com posições no `CRA022009KI`. Os caminhos somam **14,36 pb** de exposição. O retorno observado entre 17 e 25 de setembro de 2024 foi **−2,70%**.

O caso mostra uma relação que só aparece ao atravessar duas posições em cotas. As carteiras trimestrais dos FIAGROs são de junho e as cotas vêm de agosto. A exposição reconstruída é muito menor que a queda. Atribuir a perda exigiria as marcações do CRA, as demais posições e as movimentações no período.

## Como reproduzir

```bash
python3 research/discovery/scan.py
python3 -m unittest discover -s research/discovery -v
```

O programa guarda ou reutiliza os ZIPs públicos em `test-results`. A saída padrão fica em `test-results/discovery/results`. Use `--event agrogalaxy` para rodar um caso ou `--out DIRETÓRIO` para gravar em outro local.

- `casos.csv` ordena os fundos pelo risco adicional filtrado e informa o retorno observado.
- `caminhos.csv` guarda CNPJs, documentos de carteira, datas de entrega, valores, patrimônio, títulos e contribuição em pontos-base.
- `resultado.json` reúne contagens por corte, cobertura de cotas e hashes das fontes. O [resultado da execução de referência](resultado.json) está incluído aqui.

Os registros históricos podem incorporar revisões posteriores. Tratamos entrega e fim de sigilo como aproximações da disponibilidade pré-evento. Os caminhos podem compartilhar o mesmo título e veículo. A avaliação mede a capacidade de descobrir exposições nas três crises dadas e depende da cobertura dos títulos e fundos nos dados.
