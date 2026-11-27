import type { Response } from "express";

type Client = { res: Response; projectId: string };

const clients = new Set<Client>();

export function addSseClient(projectId: string, res: Response) {
  const client: Client = { projectId, res };
  clients.add(client);
  res.on("close", () => clients.delete(client));
}

export function publish(projectId: string, event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    if (client.projectId === projectId) client.res.write(payload);
  }
}
