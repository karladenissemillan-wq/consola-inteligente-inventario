import j from './src/data/inventario.json?type=json';
const catalogo = new Map(j.articulos.map(a => [a.id, a]));

import { analizarInventario } from './src/lib/inventarioAnalyzer';

const r = analizarInventario(catalogo);
console.log('Total:', r.totalArticulos);
console.log('DISPONIBLE:', r.porEstado.DISPONIBLE);
console.log('BAJO_MINIMO:', r.porEstado.BAJO_MINIMO);
console.log('NO_DISPONIBLE:', r.porEstado.NO_DISPONIBLE);
console.log('DATO_INVALIDO:', r.porEstado.DATO_INVALIDO);
console.log('Artículos dato inválido:', r.articulosConDatoInvalido.length);
console.log('Artículos NO_DISPONIBLE:', r.articulosNO_DISPONIBLE.length);
console.log('Artículos BAJO_MINIMO:', r.articulosBAJO_MINIMO.length);
console.log('Kits incompletos:', r.kitsIncompletos.length);
console.log('Costo total:', r.costoTotalInventario);
console.log('Costo calculable:', r.costoTotalCalculable);
console.log('Ciclos:', r.articulosConCiclo.length);
console.log('Dep faltantes:', r.articulosConDependenciaFaltante.length);
console.log('Costos extremos:', r.articulosConCostoExtremo.length);
console.log('Impacto cascada:', r.impactoCascada.size);