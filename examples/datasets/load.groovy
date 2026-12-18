// Runs when Gremlin Server starts, in place of its own sample script. Makes one
// in-memory graph per dataset, each with a traversal source of its own. It fills
// the graph "<name>_graph" if the configuration of the server has one, as
// gremlin-server.yaml here does, and else one of its own.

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

// Enough of Microsoft's script for SQL Server to read its rows: INSERT statements with
// numbers, NULL, 'text' (N'text' too, with '' for a quote) and pictures as 0x....
// Every value comes back as text, or null. Names start in lower case: CategoryID is categoryID.
def unnamed = [
  'Customers': ['CustomerID', 'CompanyName', 'ContactName', 'ContactTitle', 'Address', 'City', 'Region', 'PostalCode', 'Country', 'Phone', 'Fax'],
  'Order Details': ['OrderID', 'ProductID', 'UnitPrice', 'Quantity', 'Discount'],
]
def rows = [:]
def table = { name ->
  if (rows.isEmpty()) {
    def s = new File('/datasets/northwind.sql').getText('UTF-8')
    def at = s =~ /(?m)^INSERT\s+(?:INTO\s+)?"([^"]+)"\s*(?:\(([^)]*)\))?\s*VALUES\s*\(/
    while (at.find()) {
      def columns = at.group(2) ? at.group(2).split(',').collect { it.trim().replace('"', '') } : unnamed[at.group(1)]
      def values = []
      int i = at.end()
      while (true) {
        while (Character.isWhitespace(s.charAt(i))) i++
        if (s.charAt(i) == 'N' as char && s.charAt(i + 1) == "'" as char) i++
        if (s.charAt(i) == "'" as char) {
          def text = new StringBuilder()
          for (i++; ; i++) {
            if (s.charAt(i) != "'" as char) text.append(s.charAt(i))
            else if (s.charAt(i + 1) == "'" as char) { text.append("'"); i++ }
            else { i++; break }
          }
          values << text.toString()
        } else {
          int end = i
          while (s.charAt(end) != ',' as char && s.charAt(end) != ')' as char) end++
          def word = s.substring(i, end).trim()
          values << (word == 'NULL' || word.startsWith('0x') ? null : word)
          i = end
        }
        while (Character.isWhitespace(s.charAt(i))) i++
        if (s.charAt(i++) == ')' as char) break
      }
      if (columns.size() != values.size()) throw new IllegalStateException("${at.group(1)}: ${values.size()} values for ${columns.size()} columns")
      rows.computeIfAbsent(at.group(1)) { [] } << [columns.collect { it[0].toLowerCase() + it.substring(1) }, values].transpose().collectEntries { it }
    }
  }
  rows[name] ?: []
}

def northwind = { graph ->
  def known = [:] // [label, id in the file] -> vertex
  // Ids and links are left out, since edges say the same; so are the embedded pictures.
  def skip = ['picture', 'photo', 'photoPath', 'homePage', 'reportsTo', 'shipVia'] as Set
  def typed = { key, v ->
    if (key in ['unitPrice', 'freight']) return (v as BigDecimal).setScale(2) // money
    if (key == 'discount') return v as BigDecimal
    if (key in ['unitsInStock', 'unitsOnOrder', 'reorderLevel', 'quantity']) return v as Integer
    if (key == 'discontinued') return v == '1'
    if (key.endsWith('Date')) {
      def format = new java.text.SimpleDateFormat('M/d/yyyy')
      format.timeZone = TimeZone.getTimeZone('UTC')
      return format.parse(v)
    }
    v
  }
  def fill = { element, row ->
    row.each { k, v -> if (!k.endsWith('ID') && !skip.contains(k) && v) element.property(k, typed(k, v)) }
    element
  }
  def load = { label, file, id -> table(file).each { r ->
    def v = fill(graph.addVertex(T.label, label), r)
    if (label == 'employee') v.property('name', "${r.firstName} ${r.lastName}".toString())
    else if (label == 'order') v.property('name', "order ${r.orderID}".toString())
    else if (r["${label}Name"] || r.companyName) v.property('name', r["${label}Name"] ?: r.companyName)
    known[[label, r[id]]] = v
  } }
  load('category', 'Categories', 'categoryID')
  load('supplier', 'Suppliers', 'supplierID')
  load('product', 'Products', 'productID')
  load('customer', 'Customers', 'customerID')
  load('employee', 'Employees', 'employeeID')
  load('shipper', 'Shippers', 'shipperID')
  load('order', 'Orders', 'orderID')
  def link = { a, name, b -> a && b ? a.addEdge(name, b) : null }
  table('Products').each { r ->
    link(known[['product', r.productID]], 'in_category', known[['category', r.categoryID]])
    link(known[['supplier', r.supplierID]], 'supplies', known[['product', r.productID]])
  }
  table('Employees').each { r -> link(known[['employee', r.employeeID]], 'reports_to', known[['employee', r.reportsTo]]) }
  table('Orders').each { r ->
    def order = known[['order', r.orderID]]
    link(known[['customer', r.customerID]], 'placed', order)
    link(known[['employee', r.employeeID]], 'handled', order)
    link(order, 'shipped_by', known[['shipper', r.shipVia]])
  }
  table('Order Details').each { r ->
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
