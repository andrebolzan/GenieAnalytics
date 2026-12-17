# 05 - Defeitos Conhecidos

## 🐞 Bugs Mapeados

### 1. Falha de Build por Rede (Frontend)
- **Sintoma:** O comando `npm install` no Dockerfile do frontend ocasionalmente falha com erro `EAI_AGAIN`.
- **Causa:** Instabilidade de resolução DNS durante o build em ambientes restritos.
- **Solução Paliativa:** Executar o build localmente e copiar a pasta `dist` ou garantir DNS estável no Docker Engine.

### 2. Duplicidade de SN no Inventário
- **Sintoma:** CPEs com o mesmo Serial Number aparecem múltiplas vezes no banco operacional.
- **Impacto:** O coletor ignora dispositivos duplicados para evitar corrupção do histórico, registrando o erro no log.
- **Ação Necessária:** Implementar no frontend um aviso de "SN Duplicado detectado no ACS" para o operador.

### 3. Latência em Dashboards Globais
- **Sintoma:** Dashboards demoram >5s para carregar em parques com >1000 CPEs.
- **Causa:** Queries diretas no PostgreSQL sem agregação prévia ou cache.
- **Ação Necessária:** Implementar o item GA-008 (Redis) do backlog.

### 4. Coordenadas Inválidas
- **Sintoma:** Algumas CPEs reportam coordenadas (0,0) ou fora do range [-90, 90].
- **Causa:** Falha de hardware ou GPS não inicializado.
- **Ação Necessária:** Adicionar validação na função `captureCpeSnapshot` para descartar coordenadas nulas.
