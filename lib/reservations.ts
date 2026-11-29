export type BookingKind = "campino" | "eventi";
export const eventTypes = ["Compleanno", "Evento CVA", "Laurea", "Riunione", "Cena", "Altro", "Milan club", "Osteria Pierantonio", "Riunione comitato terremoto", "Consiglio di quartiere"] as const;
export type EventType = typeof eventTypes[number];

export function validEventType(value: string): value is EventType {
  return eventTypes.some((type) => type === value);
}

export function managementPath(kind: BookingKind) {
  return kind === "eventi" ? "/gestione/eventi" : "/gestione";
}
