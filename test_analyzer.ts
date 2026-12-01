import { analizarInventario } from './src/lib/inventarioAnalyzer';
const j = require('./src/data/inventario.json');
const catalogo = new Map(j.articulos.map(a => [a.id, a]));

console.log('=== TESTS CON 5 IDs CONCRETOS (usando analizarInventario) ===\n');

// Ejecutar análisis completo
const resultado = analizarInventario(catalogo);

console.log('--- Clasificación por estado ---');
console.log('Total artículos:', resultado.totalArticulos);
console.log('DISPONIBLE:', resultado.porEstado.DISPONIBLE);
console.log('BAJO_MINIMO:', resultado.porEstado.BAJO_MINIMO);
console.log('NO_DISPONIBLE:', resultado.porEstado.NO_DISPONIBLE);
console.log('DATO_INVALIDO:', resultado.porEstado.DATO_INVALIDO);

console.log('\n--- Casos problemáticos ---');
console.log('Artículos con dato inválido:', resultado.articulosConDatoInvalido.sort().join(', '));
console.log('Artículos NO_DISPONIBLE:', resultado.articulosNO_DISPONIBLE.sort().join(', '));
console.log('Artículos BAJO_MINIMO:', resultado.articulosBAJO_MINIMO.sort().join(', '));

console.log('\n--- Kits incompletos/en riesgo ---');
resultado.kitsIncompletos.forEach(k => {
  console.log(`  ${k.id}: ${k.nombre}`);
  console.log(`    Motivo: ${k.motivo}`);
  console.log(`    Subtotal parcial: $${k.subtotalParcial}`);
  console.log(`    Costo total calculable: ${k.costoTotalCalculable}`);
});

console.log('\n--- Ciclos detectados ---');
console.log('Artículos en ciclo:', resultado.articulosConCiclo.sort().join(', '));

console.log('\n--- Dependencias faltantes ---');
console.log('Artículos con dependencia faltante:', resultado.articulosConDependenciaFaltante.sort().join(', '));

console.log('\n--- Costos extremos ---');
console.log('Artículos con costo extremo:', resultado.articulosConCostoExtremo.sort().join(', '));

console.log('\n--- Impacto en cascada ---');
console.log('Número de artículos afectados en cascada:', resultado.impactoCascada.size);
const afectadosOrdenados = Array.from(resultado.impactoCascada.entries())
  .sort((a, b) => a[1].profundidad - b[1].profundidad)
  .slice(0, 10);
afectadosOrdenados.forEach(([id, info]) => {
  console.log(`  ${id}: profundidad ${info.profundidad} - ${info.motivo}`);
});