// Umbrales decimales en bytes; incluir reservas de cargas concurrentes.
export function evaluarEspacio(ocupado, reservado, carga) {
  for (const n of [ocupado,reservado,carga]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new TypeError("Contador de almacenamiento inválido");
  }
  const actual=ocupado+reservado;
  const proyectado=actual+carga;
  if (!Number.isSafeInteger(actual)||!Number.isSafeInteger(proyectado)) throw new RangeError("Contador fuera de rango");
  const nivel=proyectado>=9000000000?"bloqueado":proyectado>=8000000000?"alerta-8gb":proyectado>=7000000000?"alerta-7gb":"normal";
  return {actual,proyectado,nivel,permitido:proyectado<9000000000};
}
