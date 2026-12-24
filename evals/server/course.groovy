def globals = [g: traversal().withEmbedded(shop_graph), archive: traversal().withEmbedded(archive_graph),
  parcels: traversal().withEmbedded(parcels_graph)]
globals
