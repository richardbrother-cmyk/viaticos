// Datos iniciales que se cargan una sola vez al preparar una instalación nueva.
// Son un punto de partida: el catálogo de cuentas y las divisiones se sustituyen
// por los reales desde Administración (o pegándolos directo en la hoja).

import { AJUSTES } from "./negocio"

export const SEMILLA = {
  ajustes: Object.entries(AJUSTES).map(([clave, a]) => ({ clave, valor: a.defecto, descripcion: a.descripcion })),
  divisiones: [
    { codigo: "4105", nombre: "División 4105", descripcion: null, activo: true },
    { codigo: "4106", nombre: "División 4106", descripcion: null, activo: true },
  ],
  cuentas_contables: [
    { cuenta: "6121000001", nombre: "Alimentos y consumos en viaje", grupo: "Viáticos", activo: true },
    { cuenta: "6121000002", nombre: "Hospedaje", grupo: "Viáticos", activo: true },
    { cuenta: "6121000003", nombre: "Boletos de avión", grupo: "Viáticos", activo: true },
    { cuenta: "6121000004", nombre: "Taxis y transporte terrestre", grupo: "Viáticos", activo: true },
    { cuenta: "6121000005", nombre: "Gasolina y combustibles", grupo: "Viáticos", activo: true },
    { cuenta: "6121000006", nombre: "Peajes y casetas", grupo: "Viáticos", activo: true },
    { cuenta: "6121000007", nombre: "Estacionamiento", grupo: "Viáticos", activo: true },
    { cuenta: "6121200001", nombre: "Gastos no deducibles", grupo: "No deducibles", activo: true },
  ],
}
