import org.ofdrw.converter.ImageMaker;
import org.ofdrw.reader.OFDReader;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * 可选 Java 交叉渲染器（ofdrw-converter 2.5.4）。
 * 用法：mvn exec:java -Dexec.mainClass="OfdToPng" -Dexec.args="<input.ofd> <outDir> [ppm]"
 */
public class OfdToPng {
    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: OfdToPng <input.ofd> <outDir> [ppm]");
            System.exit(1);
        }
        Path src = Paths.get(args[0]);
        File outDir = new File(args[1]);
        double ppm = args.length >= 3 ? Double.parseDouble(args[2]) : (144.0 / 25.4);
        outDir.mkdirs();

        try (OFDReader reader = new OFDReader(src)) {
            ImageMaker maker = new ImageMaker(reader, ppm);
            for (int i = 0; i < maker.pageSize(); i++) {
                BufferedImage img = maker.makePage(i);
                File dst = new File(outDir, "page-" + (i + 1) + ".png");
                ImageIO.write(img, "PNG", dst);
            }
        }
    }
}
