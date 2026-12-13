import com.graphhopper.GraphHopper;
import com.graphhopper.GraphHopperConfig;
import com.graphhopper.config.Profile;
import com.graphhopper.routing.ev.Subnetwork;
import com.graphhopper.storage.BaseGraph;
import com.graphhopper.util.FetchMode;
import com.graphhopper.util.PMap;
import java.io.BufferedOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** Export GraphHopper 10's directed costs from an offline copy of the BigSochi graph. */
public final class ExportGraph {
    private record Arc(int target, int lengthCm, int timeMs, int costMs, int shape) {}

    private static Profile profile(String name, String... models) {
        var profile = new Profile(name);
        profile.getHints().remove("custom_model");
        return profile.putHint("custom_model_files", List.of(models));
    }

    private static DataOutputStream output(Path path) throws IOException {
        return new DataOutputStream(new BufferedOutputStream(Files.newOutputStream(path)));
    }

    private static void point(DataOutputStream out, double lon, double lat, double ele) throws IOException {
        out.writeInt((int) Math.round(lon * 1e6));
        out.writeInt((int) Math.round(lat * 1e6));
        out.writeShort((int) Math.round(ele + 1000));
    }

    private static int[] shapes(BaseGraph graph, Path path) throws IOException {
        int[] offsets = new int[graph.getEdges()];
        try (var out = output(path)) {
            var edges = graph.getAllEdges();
            while (edges.next()) {
                var line = edges.fetchWayGeometry(FetchMode.PILLAR_ONLY);
                if (line.size() > 65535) throw new IOException("Too many edge samples");
                offsets[edges.getEdge()] = out.size();
                out.writeShort(line.size());
                for (int i = 0; i < line.size(); i++) {
                    point(out, line.getLon(i), line.getLat(i), line.getEle(i));
                }
            }
        }
        return offsets;
    }

    private static void export(GraphHopper gh, Profile profile, int[] offsets, Path dir) throws IOException {
        var graph = gh.getBaseGraph();
        var nodes = graph.getNodeAccess();
        var mask = gh.getEncodingManager().getBooleanEncodedValue(Subnetwork.key(profile.getName()));
        var weights = gh.createWeighting(profile, new PMap());
        var explorer = graph.createEdgeExplorer();
        var arcs = new ArrayList<Arc>();
        try (var out = output(dir.resolve(profile.getName() + ".net"))) {
            out.writeInt(graph.getNodes());
            for (int node = 0; node < graph.getNodes(); node++) {
                int first = arcs.size();
                var edge = explorer.setBaseNode(node);
                while (edge.next()) {
                    if (edge.get(mask)) continue;
                    double weight = weights.calcEdgeWeight(edge, false);
                    if (!Double.isFinite(weight)) continue;
                    int shape = offsets[edge.getEdge()] * 2 + (edge.getEdgeKey() & 1);
                    arcs.add(new Arc(edge.getAdjNode(), (int) Math.round(edge.getDistance() * 100),
                        Math.toIntExact(weights.calcEdgeMillis(edge, false)),
                        Math.toIntExact(Math.round(weight * 1000)), shape));
                }
                point(out, nodes.getLon(node), nodes.getLat(node), nodes.getEle(node));
                out.writeInt(first);
                out.writeShort(arcs.size() - first);
            }
            for (Arc arc : arcs) {
                out.writeInt(arc.target);
                out.writeInt(arc.lengthCm);
                out.writeInt(arc.timeMs);
                out.writeInt(arc.costMs);
                out.writeInt(arc.shape);
            }
            System.out.printf("%s: %d nodes, %d arcs, %d bytes%n",
                profile.getName(), graph.getNodes(), arcs.size(), out.size());
        }
    }

    public static void main(String[] args) throws IOException {
        var config = new GraphHopperConfig()
            .putObject("graph.location", args[0])
            .putObject("import.osm.ignored_highways", List.of())
            .putObject("graph.elevation.provider", "noop")
            .setProfiles(List.of(profile("foot", "foot.json", "foot_elevation.json"),
                profile("bike", "bike.json", "bike_elevation.json"), profile("car", "car.json")));
        var gh = new GraphHopper().init(config).setElevation(true).setAllowWrites(false);
        if (!gh.load()) throw new IOException("Extract gh-cache.tar.gz before export");
        try {
            Path out = Files.createDirectories(Path.of(args[1]));
            int[] offsets = shapes(gh.getBaseGraph(), out.resolve("shapes.bin"));
            for (Profile profile : gh.getProfiles()) export(gh, profile, offsets, out);
        } finally {
            gh.close();
        }
    }
}
