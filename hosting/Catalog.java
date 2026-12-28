import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.neo4j.configuration.GraphDatabaseSettings;
import org.neo4j.configuration.connectors.*;
import org.neo4j.dbms.api.*;
import org.neo4j.graphdb.*;

// No service ports. A worker can only see its own disposable database copy.
public final class Catalog {
    private static final ObjectMapper json = new ObjectMapper();

    // Called at build time only. Use the Phase 3 importer’s graph and schema.
    @SuppressWarnings("unchecked")
    static void build(GraphDatabaseService db, Path input) throws IOException {
        var snapshot = json.readValue(input.toFile(), Map.class);
        var nodes = (Map<String, Map<String, Map<String, Object>>>) snapshot.get("nodes");
        var edges = (Map<String, List<List<String>>>) snapshot.get("edges");
        var targets = (Map<String, String>) snapshot.get("targets");
        try (var tx = db.beginTx()) {
            Map<String, Node> ids = new HashMap<>();
            nodes.forEach((label, group) -> group.forEach((id, fields) -> {
                var node = tx.createNode(Label.label(label));
                fields.forEach(node::setProperty);
                ids.put(label + id, node);
            }));
            edges.forEach((kind, links) -> links.forEach(pair ->
                ids.get("Product" + pair.get(0)).createRelationshipTo(
                    ids.get(targets.get(kind) + pair.get(1)), RelationshipType.withName(kind))));
            tx.commit();
        }
        try (var tx = db.beginTx()) {
            for (String statement : (List<String>) snapshot.get("schema")) {
                tx.execute(statement).close();
            }
            tx.commit();
        }
        try (var tx = db.beginTx()) {
            tx.schema().awaitIndexesOnline(60, TimeUnit.SECONDS);
        }
    }

    static void verify(DatabaseManagementService service, GraphDatabaseService db) {
        try (var tx = service.database("system").beginTx();
             var info = tx.execute("SHOW DATABASES YIELD name, access WHERE name = 'neo4j' RETURN access")) {
            if (!"read-only".equals(info.next().get("access"))) throw new IllegalStateException("Write access");
        }
        try (var tx = db.beginTx();
             var products = tx.execute("MATCH (p:Product) RETURN count(p) AS n");
             var reviews = tx.execute("MATCH (:Product)-[r:HAS_REVIEW]->(:Review) RETURN count(r) AS n")) {
            if (!Long.valueOf(1000).equals(products.next().get("n")) ||
                !Long.valueOf(10000).equals(reviews.next().get("n"))) throw new IllegalStateException("Wrong snapshot");
        }
    }

    @SuppressWarnings("unchecked")
    static Object query(GraphDatabaseService db, Map<String, Object> req, int timeout) {
        boolean explain = "explain".equals(req.get("action"));
        String cypher = (String) req.get("cypher");
        int limit = (int) req.get("limit");
        var params = (Map<String, Object>) req.get("parameters");
        try (var tx = db.beginTx(timeout, TimeUnit.MILLISECONDS);
             var result = tx.execute((explain ? "EXPLAIN " : "") + cypher, params)) {
            var plan = result.getQueryExecutionType();
            if (plan.isExplained() != explain || plan.queryType() != QueryExecutionType.QueryType.READ_ONLY)
                return Map.of("error", "QUERY_RESTRICTED");
            if (explain) {
                for (var status : result.getGqlStatusObjects())
                    if (Set.of("01N50","01N51","01N52").contains(status.gqlStatus()))
                        return Map.of("error", "SCHEMA_MISMATCH");
                return Map.of("planned", true);
            }
            var columns = result.columns();
            var rows = new ArrayList<List<Object>>();
            while (result.hasNext()) {
                if (rows.size() >= limit) return Map.of("error", "RESULT_LIMIT");
                var row = result.next();
                rows.add(columns.stream().map(row::get).toList());
            }
            // Closing without a commit also rolls the transaction back.
            return Map.of("rows", rows, "columns", columns);
        } catch (RuntimeException ex) {
            return Map.of("error", explain ? "DATABASE_PLANNING" : "DATABASE_EXECUTION");
        }
    }

    public static void main(String[] args) throws Exception {
        boolean creating = args[0].equals("build");
        var builder = new DatabaseManagementServiceBuilder(Path.of(args[1]))
            .setConfig(BoltConnector.enabled, false)
            .setConfig(HttpConnector.enabled, false)
            .setConfig(HttpsConnector.enabled, false)
            .setConfig(GraphDatabaseSettings.pagecache_memory, 32L << 20)
            .setConfig(GraphDatabaseSettings.preallocate_logical_logs, false)
            .setConfig(GraphDatabaseSettings.preallocate_store_files, false);
        if (!creating) builder.setConfig(GraphDatabaseSettings.read_only_databases, Set.of("neo4j"));
        var service = builder.build();
        try {
            var db = service.database("neo4j");
            if (creating) {
                build(db, Path.of(args[2]));
                return;
            }
            verify(service, db);
            System.out.println("{\"ready\":true}");
            var reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
            String line;
            while ((line = reader.readLine()) != null) {
                var request = json.readValue(line, Map.class);
                System.out.println(json.writeValueAsString(query(db, request, Integer.parseInt(args[2]))));
            }
        } finally {
            service.shutdown();
        }
    }
}
