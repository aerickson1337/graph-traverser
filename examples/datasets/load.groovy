// Runs when Gremlin Server starts, in place of its own sample script. Makes one
// in-memory graph per dataset, each with a traversal source of its own. It fills
// the graph "<name>_graph" if the configuration of the server has one, as in demo/.

def configured = { name ->
  try { return binding.getVariable(name) } catch (MissingPropertyException e) { return null }
}

def open = { name ->
  def ready = configured(name + '_graph')
  if (ready != null) return ready
  def conf = new org.apache.commons.configuration2.BaseConfiguration()
  conf.setProperty('gremlin.tinkergraph.vertexIdManager', 'LONG')
  conf.setProperty('gremlin.tinkergraph.edgeIdManager', 'LONG')
  TinkerGraph.open(conf)
}

// Gremlin Server runs this script again for every session, so also for every
// transaction. Fill a graph only once, even if someone has emptied it since.
def once = { name, fill ->
  def graph = open(name)
  if (!graph.variables().get('filled').isPresent()) {
    fill(graph)
    if (graph.features().graph().supportsTransactions()) graph.tx().commit()
    graph.variables().set('filled', true)
  }
  traversal().withEmbedded(graph)
}

def fromFile = { path -> return { graph -> traversal().withEmbedded(graph).io(path).read().iterate() } }

// Enough CSV for these files: quoted fields, with "" for a quote inside one.
def csv = { name ->
  def rows = [], row = [], field = new StringBuilder(), quoted = false
  def text = new File("/datasets/northwind/${name}.csv").getText('UTF-8').replace('\r', '')
  if (!text.endsWith('\n')) text += '\n'
  for (int i = 0; i < text.length(); i++) {
    char c = text.charAt(i)
    if (quoted) {
      if (c != '"' as char) field.append(c)
      else if (i + 1 < text.length() && text.charAt(i + 1) == '"' as char) { field.append(c); i++ }
      else quoted = false
    } else if (c == '"' as char) quoted = true
    else if (c == ',' as char || c == '\n' as char) {
      row << field.toString(); field.setLength(0)
      if (c == '\n' as char) { rows << row; row = [] }
    } else field.append(c)
  }
  def head = rows.remove(0)
  // A few values have a comma but no quotes. What follows it starts with a space.
  rows.each { r -> for (int i = 1; r.size() > head.size() && i < r.size(); i++) if (r[i].startsWith(' ')) { r[i - 1] += ',' + r[i]; r.remove(i--) } }
  rows.findAll { it.size() >= head.size() }.collect { r -> [head, r].transpose().collectEntries { it } }
}

def northwind = { graph ->
  def known = [:] // [label, id in the file] -> vertex
  // Ids and links are left out, since edges say the same; so are the embedded pictures.
  def skip = ['picture', 'photo', 'photoPath', 'homePage', 'reportsTo', 'shipVia'] as Set
  def typed = { key, v ->
    if (key in ['unitPrice', 'freight', 'discount']) return v as BigDecimal
    if (key in ['unitsInStock', 'unitsOnOrder', 'reorderLevel', 'quantity']) return v as Integer
    if (key == 'discontinued') return v == '1'
    if (key.endsWith('Date')) return java.sql.Timestamp.valueOf(v) as Date
    v
  }
  def fill = { element, row ->
    row.each { k, v -> if (!k.endsWith('ID') && !skip.contains(k) && v && v != 'NULL') element.property(k, typed(k, v)) }
    element
  }
  def load = { label, file, id -> csv(file).each { r ->
    def v = fill(graph.addVertex(T.label, label), r)
    if (label == 'employee') v.property('name', "${r.firstName} ${r.lastName}".toString())
    else if (label == 'order') v.property('name', "order ${r.orderID}".toString())
    else if (r["${label}Name"] || r.companyName) v.property('name', r["${label}Name"] ?: r.companyName)
    known[[label, r[id]]] = v
  } }
  load('category', 'categories', 'categoryID')
  load('supplier', 'suppliers', 'supplierID')
  load('product', 'products', 'productID')
  load('customer', 'customers', 'customerID')
  load('employee', 'employees', 'employeeID')
  load('shipper', 'shippers', 'shipperID')
  load('order', 'orders', 'orderID')
  def link = { a, name, b -> a && b ? a.addEdge(name, b) : null }
  csv('products').each { r ->
    link(known[['product', r.productID]], 'in_category', known[['category', r.categoryID]])
    link(known[['supplier', r.supplierID]], 'supplies', known[['product', r.productID]])
  }
  csv('employees').each { r -> link(known[['employee', r.employeeID]], 'reports_to', known[['employee', r.reportsTo]]) }
  csv('orders').each { r ->
    def order = known[['order', r.orderID]]
    link(known[['customer', r.customerID]], 'placed', order)
    link(known[['employee', r.employeeID]], 'handled', order)
    link(order, 'shipped_by', known[['shipper', r.shipVia]])
  }
  csv('order-details').each { r ->
    def line = link(known[['order', r.orderID]], 'contains', known[['product', r.productID]])
    if (line) fill(line, r)
  }
}

def globals = [:]
globals << [air_routes: once('air_routes', fromFile('/datasets/air-routes.graphml'))]
globals << [air_routes_small: once('air_routes_small', fromFile('/datasets/air-routes-small.graphml'))]
globals << [northwind: once('northwind', northwind)]
globals << [grateful_dead: once('grateful_dead', fromFile('data/grateful-dead.kryo'))]
globals << [modern: once('modern', fromFile('data/tinkerpop-modern.kryo'))]
globals
