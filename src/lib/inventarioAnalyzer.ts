/**
 * Módulo de análisis de dominio puro para consola de inventario.
 * Procesa el catálogo completo y devuelve resultados auditables.
 * 
 * Dependencias: Ninguna (tipo puro, recibe datos por parámetro).
 * 
 * Casos cubiertos:
 * - Validación de datos inválidos (negativos, nulos, NaN, no numérico)
 * - Estados de disponibilidad (DISPONIBLE, BAJO_MINIMO, NO_DISPONIBLE, DATO_INVALIDO)
 * - Detección de dependencias faltantes (DEPENDENCIA_FALTANTE)
 * - Detección de ciclos en grafo de dependencias (CICLO_DETECTADO)
 * - Cálculo de costos individuales y acumulados para kits/compuestos
 * - Marcado de kits incompletos/en riesgo
 * - Análisis de impacto en cascada
 * - Indicadores globales del inventario
 */

import type { ArticuloInventario, ComponenteInsumo } from "../types/inventario";

/**
 * Umbral de costo "extremo" para flag de auditoría.
 * Cualquier costo unitario con valor absoluto > 10000 se considera extremo.
 */
const COSTO_EXTRMO_LIMITE = 10000;

/**
 * Helper: determina si un número es "no numérico" (NaN, null, undefined)
 */
function esValorNoNumerico(v: unknown): v is null | undefined | NaN {
  if (v === null || v === undefined) return true;
  if (typeof v === "number" && Number.isNaN(v)) return true;
  return false;
}

/**
 * Helper: determina si un número es "no numérico" o no es un número finito
 */
function esNoNumericoOFinit(v: unknown): boolean {
  if (esValorNoNumerico(v)) return true;
  if (typeof v === "number" && !Number.isFinite(v)) return true;
  return false;
}

/**
 * Valida y clasifica el estado de disponibilidad de un artículo individual.
 * Aplica la regla de prioridad:
 * 1. Si estado explícito es NO_DISPONIBLE -> NO_DISPONIBLE
 * 2. Si cantidad_disponible es NaN/null/no_numérico/negativo -> DATO_INVALIDO
 * 3. Si cantidad_disponible <= 0 -> NO_DISPONIBLE
 * 4. Si cantidad_disponible < stock_minimo -> BAJO_MINIMO
 * 5. Caso contrario -> DISPONIBLE
 */
function clasificarEstadoDisponibilidad(
  art: ArticuloInventario
): { estado: "DISPONIBLE" | "BAJO_MINIMO" | "NO_DISPONIBLE" | "DATO_INVALIDO"; esAuditoria: boolean; motivo?: string } {
  // Prioridad 1: estado explícito NO_DISPONIBLE
  if (art.estado_disponibilidad === "NO_DISPONIBLE") {
    return { estado: "NO_DISPONIBLE", esAuditoria: false, motivo: undefined };
  }

  // Validación de cantidad_disponible
  const cantidad = art.cantidad_disponible;
  if (esNoNumericoOFinit(cantidad)) {
    return { estado: "DATO_INVALIDO", esAuditoria: true, motivo: "Cantidad disponible nula, nula o no numérica" };
  }

  // Si cantidad es negativa -> DATO_INVALIDO
  if (cantidad < 0) {
    return { estado: "DATO_INVALIDO", esAuditoria: true, motivo: `Cantidad disponible negativa (${cantidad})` };
  }

  // Si cantidad es 0 -> NO_DISPONIBLE
  if (cantidad === 0) {
    return { estado: "NO_DISPONIBLE", esAuditoria: false, motivo: undefined };
  }

  // Validación de stock_minimo
  const stockMin = art.stock_minimo;
  if (esNoNumericoOFinit(stockMin)) {
    // Si stock_minimo es nulo/no numérico pero cantidad > 0, tratamos como sin límite (0)
    return { estado: cantidad > 0 ? "DISPONIBLE" : "DATO_INVALIDO", esAuditoria: true, motivo: "Stock mínimo nulo o no numérico" };
  }

  // Si cantidad < stock_minimo -> BAJO_MINIMO
  if (cantidad < stockMin) {
    return { estado: "BAJO_MINIMO", esAuditoria: false, motivo: undefined };
  }

  // Caso contrario -> DISPONIBLE
  return { estado: "DISPONIBLE", esAuditoria: false, motivo: undefined };
}

/**
 * Valida el costo unitario: retorna true si requiere auditoría (negativo o extremo).
 */
function validarCostoUnitario(costo: number): { esAuditoria: boolean; esExtremo: boolean; motivo?: string } {
  if (costo < 0) {
    return { esAuditoria: true, esExtremo: false, motivo: `Costo unitario negativo (${costo})` };
  }
  if (costo > COSTO_EXTRMO_LIMITE) {
    return { esAuditoria: true, esExtremo: true, motivo: `Costo unitario extremo (${costo})` };
  }
  return { esAuditoria: false, esExtremo: false, motivo: undefined };
}

/**
 * Recorrido de grafo de dependencias para detectar ciclos.
 * Usa el conjunto `visiting` por-request para detectar ciclos.
 * Retorna el ciclo encontrado o null si no hay ciclos.
 */
function detectarCicloGrafo(
  id: string,
  grafo: Map<string, string[]>, // mapeo id -> ids de los que depende (dependencia_de_id reversed para dependientes)
  visiting: Set<string>,
  rutaActual: string[]
): { ciclo?: string[]; encontrado: boolean } | null {
  if (visiting.has(id)) {
    // Ciclo detectado: encontrar dónde empieza el ciclo en la ruta actual
    const cicloInicio = rutaActual.indexOf(id);
    if (cicloInicio >= 0) {
      return { ciclo: rutaActual.slice(cicloInicio), encontrado: true };
    }
    return null;
  }

  visiting.add(id);
  rutaActual.push(id);

  const dependencias = grafo.get(id) || [];
  for (const depId of dependencias) {
    const resultado = detectarCicloGrafo(depId, grafo, visiting, rutaActual);
    if (resultado?.encontrado) return resultado;
  }

  rutaActual.pop();
  visiting.delete(id);
  return null;
}

/**
 * Calcula el costo acumulado de un kit/paquete considerando los componentes/insumos.
 * Si algún componente falta, no existe o hay un ciclo, marca el costo como INCOMPLETO/EN RIESGO.
 */
function calcularCostoAcumulado(
  articuloId: string,
  catalogo: Map<string, ArticuloInventario>,
  grafoDependencias: Map<string, string[]>,
  visiting: Set<string>
): {
  costoTotal: number | null;
  esIncompleto: boolean;
  motivo?: string;
  subtotalParcial: number;
  componentesCalculados: { id: string; cantidad: number; costoUnitario: number; subtotal: number }[];
} {
  const articulo = catalogo.get(articuloId);
  if (!articulo) {
    return { costoTotal: null, esIncompleto: true, motivo: "Artículo no encontrado en catálogo", subtotalParcial: 0, componentesCalculados: [] };
  }

  // Si no es un kit (no tiene componentes), costo es su costo unitario
  if (articulo.tipo !== "kit" || !articulo.componentes || articulo.componentes.length === 0) {
    const { esAuditoria } = validarCostoUnitario(articulo.costo_unitario);
    return {
      costoTotal: esAuditoria ? null : articulo.costo_unitario,
      esIncompleto: false,
      motivo: undefined,
      subtotalParcial: articulo.costo_unitario,
      componentesCalculados: []
    };
  }

  // Es un kit: calcular suma acumulada de componentes
  let subtotalParcial = 0;
  const componentesCalculados: { id: string; cantidad: number; costoUnitario: number; subtotal: number }[] = [];
  let hayProblema = false;
  let motivoProblema: string | undefined = undefined;

  for (const comp of articulo.componentes) {
    const idComponente = comp.id;
    const cantidadReq = comp.cantidad;
    const costoUnitarioRef = comp.costo_unitario ?? catalogo.get(idComponente)?.costo_unitario;

    // Verificar si el componente existe en el catálogo
    const componenteArticulo = catalogo.get(idComponente);
    if (!componenteArticulo) {
      hayProblema = true;
      motivoProblema = `Componente ID ${idComponente} no existe en catálogo`;
      componentesCalculados.push({ id: idComponente, cantidad: cantidadReq, costoUnitario: 0, subtotal: 0 });
      continue;
    }

    // Verificar ciclo en la dependencia
    // Verificar si el componente tiene datos inválidos (la detección de ciclos se hace a nivel de grafo completo)
    const { estado: estadoComp } = clasificarEstadoDisponibilidad(componenteArticulo);
    if (estadoComp === "DATO_INVALIDO") {
      hayProblema = true;
      motivoProblema = (motivoProblema || "") + ` Componente ${idComponente} tiene datos inválidos; `;
    }

    // Verificar si el componente está NO_DISPONIBLE o BAJO_MINIMO
    if (estadoComp === "NO_DISPONIBLE" || estadoComp === "BAJO_MINIMO") {
      hayProblema = true;
      const estadoTexto = estadoComp === "NO_DISPONIBLE" ? "no disponible" : "bajo mínimo";
      motivoProblema = (motivoProblema || "") + ` Componente ${idComponente} está ${estadoTexto}; `;
    }

    // Calcular subtotal del componente (costo unitario * cantidad requerida)
    const costoEfectivo = componenteArticulo.costo_unitario;
    const subtotalComp = costoEfectivo * cantidadReq;
    subtotalParcial += subtotalComp;
    componentesCalculados.push({
      id: idComponente,
      cantidad: cantidadReq,
      costoUnitario: costoEfectivo,
      subtotal: subtotalComp
    });
  }

  if (hayProblema) {
    return {
      costoTotal: null,
      esIncompleto: true,
      motivo: motivoProblema || "Kit con componentes con problemas de disponibilidad o datos inválidos",
      subtotalParcial,
      componentesCalculados
    };
  }

  // Todos los componentes válidos
  return {
    costoTotal: subtotalParcial,
    esIncompleto: false,
    motivo: undefined,
    subtotalParcial,
    componentesCalculados
  };
}

/**
 * Analiza el impacto en cascada: qué artículos quedan afectados cuando un insumo falla.
 * Retorna un mapa id -> lista de IDs afectados y su profundidad.
 */
function analizarImpactoCascada(
  catalogo: Map<string, ArticuloInventario>,
  idsAfectadosIniciales: Set<string>
): Map<string, { profundidad: number; motivo: string }> {
  const afectados = new Map<string, { profundidad: number; motivo: string }>();
  const porProcesar: { id: string; profundidad: number }[] = [];

  // Inicializar con los IDs iniciales (profundidad 0)
  for (const id of idsAfectadosIniciales) {
    afectados.set(id, { profundidad: 0, motivo: "Impacto directo: insumo padre con problema" });
    porProcesar.push({ id, profundidad: 0 });
  }

  // Invertir grafo: para cada artículo, encontrar qué kits lo contienen (dependientes hacia arriba)
  // Mapeo: componente -> lista de kits que lo tienen como insumo
  const componenteAKits = new Map<string, Set<string>>();
  for (const [idArt, art] of catalogo.entries()) {
    if (art.tipo === "kit" && art.componentes) {
      for (const comp of art.componentes) {
        if (!componenteAKits.has(comp.id)) componenteAKits.set(comp.id, new Set());
        componenteAKits.get(comp.id)!.add(idArt);
      }
    }
  }

  while (porProcesar.length > 0) {
    const { id, profundidad } = porProcesar.shift()!;
    const siguienteProfundidad = profundidad + 1;

    // Encontrar kits que dependen de este artículo
    const kitsHijos = componenteAKits.get(id) || new Set();

    for (const kitId of kitsHijos) {
      if (!afectados.has(kitId)) {
        afectados.set(kitId, { profundidad: siguienteProfundidad, motivo: `Afectado por cascada desde ${id} (profundidad ${profundidad})` });
        porProcesar.push({ id: kitId, profundidad: siguienteProfundidad });

        // También propagar a cualquier artículo que dependa en cascada de este kit
        // (recursión transitiva)
      }
    }
  }

  return afectados;
}

/**
 * Interfaz del resultado del análisis completo.
 */
export interface ResultadoAnalisis {
  totalArticulos: number;
  porEstado: Record<string, number>;
  articulosConDatoInvalido: string[];
  articulosNO_DISPONIBLE: string[];
  articulosBAJO_MINIMO: string[];
  articulosConCiclo: string[];
  articulosConDependenciaFaltante: string[];
  kitsIncompletos: Array<{
    id: string;
    nombre: string;
    motivo: string;
    subtotalParcial: number;
    costoTotalCalculable: number | null;
  }>;
  costoTotalInventario: number;
  costoTotalCalculable: number;
  articulosConCostoExtremo: string[];
  impactoCascada: Map<string, { profundidad: number; motivo: string }>;
}

/**
 * Analiza todo el catálogo de inventario y devuelve un ResultadoAnalisis completo.
 * 
 * @param catalogo Mapa de artículos indexados por ID
 * @returns Resultado auditables con todos los indicadores y clasificaciones
 */
export function analizarInventario(
  catalogo: Map<string, ArticuloInventario>
): ResultadoAnalisis {
  const totalArticulos = catalogo.size;

  // Inicializar contadores
  const porEstado: Record<string, number> = {
    DISPONIBLE: 0,
    BAJO_MINIMO: 0,
    NO_DISPONIBLE: 0,
    DATO_INVALIDO: 0
  };
  const articulosConDatoInvalido: string[] = [];
  const articulosNO_DISPONIBLE: string[] = [];
  const articulosBAJO_MINIMO: string[] = [];
  const articulosConCiclo: string[] = [];
  const articulosConDependenciaFaltante: string[] = [];
  const articulosConCostoExtremo: string[] = [];
  const kitsIncompletos: Array<{
    id: string;
    nombre: string;
    motivo: string;
    subtotalParcial: number;
    costoTotalCalculable: number | null;
  }> = [];

  // 1. Clasificar cada artículo por estado de disponibilidad
  for (const [id, art] of catalogo.entries()) {
    const { estado, esAuditoria, motivo } = clasificarEstadoDisponibilidad(art);
    porEstado[estado]++;

    if (estado === "DATO_INVALIDO") {
      articulosConDatoInvalido.push(id);
    }
    if (estado === "NO_DISPONIBLE") {
      articulosNO_DISPONIBLE.push(id);
    }
    if (estado === "BAJO_MINIMO") {
      articulosBAJO_MINIMO.push(id);
    }

    // 2. Detectar costos extremos/anómalos
    const { esAuditoria: esAudCosto } = validarCostoUnitario(art.costo_unitario);
    if (esAudCosto) {
      articulosConCostoExtremo.push(id);
    }

    // 3. Detectar dependencias faltantes y ciclos
    // Construir grafo de dependencias: si art.dependencia_de_id existe, agregar arista
    // Para detección de ciclos, necesitamos el grafo completo
  }

  // 4. Construir grafo de dependencias para detección de ciclos
  // grafo: id -> [ids de los que depende este artículo via dependencia_de_id]
  // Nota: dependencia_de_id significa "este artículo depende de ese otro artículo"
  const grafoDependencias = new Map<string, string[]>();
  for (const [id, art] of catalogo.entries()) {
    if (art.dependencia_de_id) {
      const existentes = grafoDependencias.get(id) || [];
      // El artículo 'id' depende de 'art.dependencia_de_id'
      // Para detección de ciclos recorremos siguiendo dependencia_de_id
      grafoDependencias.set(id, [art.dependencia_de_id]);
    }
  }

  // Detectar ciclos usando el algoritmo de visita recursiva con conjunto 'visiting' global
  // Un solo pass con tracking global para evitar detecciones duplicadas
  const visitingGlobal = new Set<string>();
  const ciclosDetectados: Set<string> = new Set();
  for (const id of catalogo.keys()) {
    const resultado = detectarCicloGrafo(id, grafoDependencias, visitingGlobal, []);
    if (resultado?.encontrado && resultado.ciclo) {
      for (const nodo of resultado.ciclo) {
        ciclosDetectados.add(nodo);
      }
    }
  }
  articulosConCiclo.push(...Array.from(ciclosDetectados));

  // 5. Detectar dependencias faltantes (insumos/dependencias que apuntan a IDs inexistentes)
  for (const [id, art] of catalogo.entries()) {
    // Verificar dependencia_de_id
    if (art.dependencia_de_id && !catalogo.has(art.dependencia_de_id)) {
      articulosConDependenciaFaltante.push(id);
    }

    // Verificar componentes de kits
    if (art.tipo === "kit" && art.componentes) {
      for (const comp of art.componentes) {
        if (!catalogo.has(comp.id)) {
          if (!articulosConDependenciaFaltante.includes(id)) {
            articulosConDependenciaFaltante.push(id);
          }
          break; // un solo flag por artículo
        }
      }
    }
  }

  // 6. Calcular costo acumulado para kits y artículos individuales
  let costoTotalInventario = 0;
  let costoTotalCalculable = 0;

  for (const [id, art] of catalogo.entries()) {
    if (art.tipo === "kit" && art.componentes) {
      // Es un kit: calcular costo acumulado
      const { costoTotal, esIncompleto, motivo, subtotalParcial } =
        calcularCostoAcumulado(id, catalogo, grafoDependencias, new Set());
      costoTotalInventario += costoTotal ?? 0; // si es null, sumamos 0 para total pero marcamos
      costoTotalCalculable += costoTotal ?? 0;

      if (esIncompleto) {
        kitsIncompletos.push({
          id,
          nombre: art.nombre,
          motivo: motivo || "Kit con problemas de componentes",
          subtotalParcial,
          costoTotalCalculable: costoTotal
        });
      }
    } else {
      // Artículo individual: costo es su costo unitario (puede tener flag auditoría)
      const { esAuditoria } = validarCostoUnitario(art.costo_unitario);
      costoTotalInventario += art.costo_unitario;
      if (!esAuditoria) {
        costoTotalCalculable += art.costo_unitario;
      }
    }
  }

  // 7. Análisis de impacto en cascada
  // Los artículos afectados son aquellos con estado DATO_INVALIDO, NO_DISPONIBLE o BAJO_MINIMO
  const idsConProblema = new Set<string>();
  for (const id of articulosConDatoInvalido) idsConProblema.add(id);
  for (const id of articulosNO_DISPONIBLE) idsConProblema.add(id);
  for (const id of articulosBAJO_MINIMO) idsConProblema.add(id);

  const impactoCascada = analizarImpactoCascada(catalogo, idsConProblema);

  // 8. Retornar resultado completo
  return {
    totalArticulos,
    porEstado,
    articulosConDatoInvalido,
    articulosNO_DISPONIBLE,
    articulosBAJO_MINIMO,
    articulosConCiclo: Array.from(new Set(articulosConCiclo)), // dedup
    articulosConDependenciaFaltante,
    kitsIncompletos,
    costoTotalInventario,
    costoTotalCalculable,
    articulosConCostoExtremo,
    impactoCascada
  };
}

export type {
  ArticuloInventario,
  ComponenteInsumo,
  ResultadoAnalisis
};