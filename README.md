# Silhueta Maker

Aplicação web que transforma uma foto ou um desenho numa silhueta para impressão 3D, com um só filamento.

- A silhueta é feita automaticamente e pode ser retocada com pincéis, com Desfazer e Refazer
- Medidas ajustáveis
- As partes soltas são ligadas para a peça sair inteira
- O ficheiro é verificado antes da descarga
- Exporta 3MF para o Bambu Studio (Bambu Lab P2S, bico de 0,4 mm) e STL

As fotos são tratadas no próprio aparelho e não são enviadas para nenhum servidor.

## Usar

Descarrega os ficheiros e abre `index.html` com duplo clique. Não precisa de instalação.

## Bibliotecas usadas

libtess.js e JSZip, na pasta `lib`, cada uma com a sua licença.
