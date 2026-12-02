# Agente de Ventas

Tablero de sell in / sell out de distribuidores CCU (MyS, Region Centro, Trucco + sell in de Quillomira, Careglio, Anselmi, Valle & Sierras).

- `agente_ventas.html` — el tablero (un solo archivo, sin dependencias). Versión 02/12.
- `AgenteVentas.gs` — backend en Google Apps Script (login, datos en Drive, acciones, mail semanal de los martes).
- `src/` — fuentes. `build1.py` + `build2.py` arman el HTML; el `.gs` sale de `engine.js` + `server.gs.js`.
- `ejemplo_mail_region_centro.png` — cómo se ve el mail semanal.

Solapas: Resumen, Vendedores, Clientes, Marcas, Acciones vigentes, KPI, Plan Espacios, Objetivos, Sell in, Cargar datos.

## Link

https://analyticsdash.github.io/agente-de-ventas/
