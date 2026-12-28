import type { QueryClient } from '@tanstack/react-query';

/** A financial change affects both views, even within the 30s cache window. */
export function invalidateReports(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
  void client.invalidateQueries({ queryKey: ['admin', 'reports'] });
}

export function invalidateStock(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ['admin', 'inventory'] });
  void client.invalidateQueries({ queryKey: ['admin', 'products'] });
  invalidateReports(client);
}
