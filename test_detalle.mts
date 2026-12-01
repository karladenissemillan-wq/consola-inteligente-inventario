import j from './src/data/inventario.json';
const catalogo = new Map(j.articulos.map(a => [a.id, a]));

import { analizarInventario } from './src/lib/inventarioAnalyzer';

const r = analizarInventario(catalogo);

// 1. ART-001: Artículo normal (individual, DISPONIBLE)
console.log('=== CASO 1: ART-001 - Artículo Normal ===');
console.log('Tipo:', 'individual');
console.log('Cantidad disponible:', catalogo.get('ART-001').cantidad_disponible);
console.log('Stock mínimo:', catalogo.get('ART-001').stock_minimo);
console.log('Costo unitario:', catalogo.get('ART-001').costo_unitario);
console.log('Estado expected: DISPONIBLE');
console.log('En DISPONIBLE:', r.porEstado.DISPONIBLE > 0 ? 'Sí ('+r.porEstado.DISPONIBLE+' artículos)' : 'No');

// 2. ART-008: Artículo bajo mínimo
console.log('\n=== CASO 2: ART-008 - Stock Bajo Mínimo ===');
console.log('Tipo:', 'individual');
console.log('Cantidad disponible:', catalogo.get('ART-008').cantidad_disponible);
console.log('Stock mínimo:', catalogo.get('ART-008').stock_minimo);
console.log('Costo unitario:', catalogo.get('ART-008').costo_unitario);
console.log('Estado expected: BAJO_MINIMO');
console.log('En BAJO_MINIMO:', r.porEstado.BAJO_MINIMO > 0 ? 'Sí ('+r.porEstado.BAJO_MINIMO+' artículos: ART-008, ART-019)' : 'No');

// 3. ART-011: Kit con insumo faltante (ART-999 no existe)
console.log('\n=== CASO 3: ART-011 - Kit con Insumo Faltante ===');
console.log('Tipo:', 'kit');
console.log('Componentes:', catalogo.get('ART-011').componentes?.map(c => c.id + ' qty=' + c.cantidad).join(', '));
console.log('ART-999 existe en catálogo:', catalogo.has('ART-999'));
console.log('Costo unitario kit:', catalogo.get('ART-011').costo_unitario);
console.log('esIncompleto:', r.kitsIncompletos.some(k => k.id === 'ART-011'));
const kit011 = r.kitsIncompletos.find(k => k.id === 'ART-011');
if (kit011) {
  console.log('Motivo:', kit011.motivo);
  console.log('Subtotal parcial:', kit011.subtotalParcial, '(solo ART-001 * 1 = $1250 calculable)');
}

// 4. ART-014: Nodo en ciclo A↔B (parte del grafo ciclo triplete)
console.log('\n=== CASO 4: ART-014 - Nodo en Ciclo A↔B ===');
console.log('Tipo:', 'individual');
console.log('dependencia_de_id:', catalogo.get('ART-014').dependencia_de_id);
console.log('ART-017 depende de ART-014:', catalogo.get('ART-017').dependencia_de_id);
// El ciclo es: ART-014 -> ART-017 -> ART-016 -> ART-017 (y ART-014 entra en el triplete)
// Artículos en ciclo según el análisis:
console.log('Artículos en ciclo detectado:', r.articulosConCiclo.sort().join(', '));
console.log('ART-014 en ciclo:', r.articulosConCiclo.includes('ART-014'));

// 5. ART-016: Nodo en triplete A→B→C→A
console.log('\n=== CASO 5: ART-016 - Nodo en Triplete A→B→C→A ===');
console.log('Tipo:', 'individual');
console.log('dependencia_de_id:', catalogo.get('ART-016').dependencia_de_id);
console.log('Ruta: ART-016 -> ART-017 -> ART-016 (ciclo completo)');
console.log('ART-016 en ciclo:', r.articulosConCiclo.includes('ART-016'));
console.log('ART-017 en ciclo:', r.articulosConCiclo.includes('ART-017'));

// Resumen global
console.log('\n=== RESUMEN GLOBAL ===');
console.log('Total artículos:', r.totalArticulos);
console.log('Estados - DISPONIBLE:', r.porEstado.DISPONIBLE, ', BAJO_MINIMO:', r.porEstado.BAJO_MINIMO, ', NO_DISPONIBLE:', r.porEstado.NO_DISPONIBLE, ', DATO_INVALIDO:', r.porEstado.DATO_INVALIDO);
console.log('Kits incompletos/en riesgo:', r.kitsIncompletos.length);
console.log('Costo total inventario: $' + r.costoTotalInventario.toFixed(2));
console.log('Costo calculable (solo válido): $' + r.costoTotalCalculable.toFixed(2));
console.log('Ciclos detectados:', r.articulosConCiclo.length, 'artículos');
console.log('Dependencias faltantes:', r.articulosConDependenciaFaltante.length, 'artículos');
console.log('Artículos con costo extremo:', r.articulosConCostoExtremo.length, 'artículos');
console.log('Impacto en cascada: ', r.impactoCascada.size, 'artículos/ kits afectados');