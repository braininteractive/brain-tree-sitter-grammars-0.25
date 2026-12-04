/*
 * Licensed under the MIT License. A block comment header.
 */
package demo.docs;

// A line comment before an import.
import java.util.List; // trailing line comment

/**
 * A documented class.
 *
 * <p>Javadoc may contain HTML, {@code inline code}, {@link java.util.List}
 * references and block tags.</p>
 *
 * @param <T> the element type
 * @author Example Author
 * @since 1.0
 * @see java.util.Collection
 */
final class Documented<T> {

    /** A single-line javadoc comment on a field. */
    private final List<T> items;

    /**
     * Creates the container.
     *
     * @param items the items, never {@code null}
     * @throws NullPointerException if {@code items} is null
     */
    public Documented(List<T> items) {
        this.items = /* inline block comment */ items;
    }

    /**
     * Returns the size.
     *
     * @return the number of items
     * @deprecated use {@link #count()} instead
     */
    @Deprecated
    public int size() { return count(); }

    /// Java 23 Markdown documentation comment (JEP 467).
    ///
    /// Returns the **count** of items, see [List#size()].
    public int count() {
        // TODO: cache this
        return items.size(); /* trailing block */
    }

    /**/
    /***/
    void empty() {
        /* multi
           line
           block */
        int x = 1 /* mid-expression */ + 2;
        String notAComment = "// not a comment /* nor this */";
    }
}
