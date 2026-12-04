// Exceptions: try-with-resources (incl. effectively-final resources),
// multi-catch, finally, custom exceptions, throws clauses, assert, labels.
package demo.errors;

import java.io.*;
import java.nio.file.*;
import java.util.concurrent.locks.ReentrantLock;

class Errors {

    static class AppException extends Exception {
        AppException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    String readFirstLine(Path path) throws AppException {
        try (var reader = Files.newBufferedReader(path);
             var writer = new StringWriter()) {
            String line = reader.readLine();
            writer.write(line);
            return writer.toString();
        } catch (NoSuchFileException | AccessDeniedException e) {
            throw new AppException("cannot open " + path, e);
        } catch (IOException e) {
            throw new AppException("io failure", e);
        } finally {
            System.out.println("done");
        }
    }

    void effectivelyFinal(BufferedReader in) throws IOException {
        final BufferedReader other = in;
        try (in; other) {
            in.readLine();
        }
    }

    synchronized void locking(ReentrantLock lock, Object monitor) {
        lock.lock();
        try {
            synchronized (monitor) {
                monitor.notifyAll();
            }
        } finally {
            lock.unlock();
        }
    }

    int loops(int[][] grid) {
        int found = -1;
        outer:
        for (int i = 0; i < grid.length; i++) {
            for (int j = 0; j < grid[i].length; j++) {
                if (grid[i][j] < 0) continue outer;
                if (grid[i][j] == 42) {
                    found = i * 100 + j;
                    break outer;
                }
            }
        }
        int k = 0;
        do {
            k++;
        } while (k < 10);
        while (true) {
            if (--k == 0) break;
        }
        assert found >= -1 : "impossible";
        assert k == 0;
        return found;
    }
}
