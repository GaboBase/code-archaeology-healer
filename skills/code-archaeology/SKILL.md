---
name: code-archaeology
description: "Analizador léxico ES/CJS de deuda técnica, dependencias circulares, enlaces rotos, blast radius transitivo y planes reversibles de saneamiento. Use when auditando repositorios o calculando impacto antes de refactorizar."
license: MIT
compatibility: all
metadata:
  category: "code-archaeology"
  opencode/slash: "false"
---

# Code Archaeology Healer (`code-archaeology`)

1. **`cah_scan_rot`**: Detecta dependencias circulares confirmadas, enlaces `.md` rotos, candidatos huérfanos heurísticos e imports dinámicos `[NO DETERMINABLE]`.
2. **`cah_blast_radius`**: Calcula impacto transitivo *upstream* y *downstream* antes de editar un módulo.
3. **`cah_archaeology_report`**: Emite recomendaciones reversibles sin mutar archivos.
