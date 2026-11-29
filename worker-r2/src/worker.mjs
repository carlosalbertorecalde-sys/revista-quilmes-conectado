// Etapa de preparación: no habilita escrituras, lecturas de objetos ni borrados.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method === "GET" && path === "/") return new Response("Hello World!");
    if (request.method === "GET" && path === "/health") return Response.json({
      servicio: "quilmes-conectado-r2",
      vinculacion: Boolean(env.QC_IMAGENES),
      cargasHabilitadas: false
    }, {headers: {"Cache-Control":"no-store"}});
    return new Response("Not found", {status:404});
  }
};
