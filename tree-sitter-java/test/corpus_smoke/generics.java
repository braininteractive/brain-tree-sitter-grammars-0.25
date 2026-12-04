// Generics: bounded type parameters, wildcards, generic methods, diamond,
// explicit type arguments, intersection bounds, raw and nested types.
package demo.generics;

import java.io.Serializable;
import java.util.*;
import java.util.function.*;

class Containers<K extends Comparable<? super K>, V> implements Iterable<Map.Entry<K, V>> {

    private final TreeMap<K, List<V>> store = new TreeMap<>();

    public <R extends Comparable<R> & Serializable> R max(Collection<? extends R> items) {
        Iterator<? extends R> it = items.iterator();
        R best = it.next();
        while (it.hasNext()) {
            R next = it.next();
            if (next.compareTo(best) > 0) best = next;
        }
        return best;
    }

    public static <T> void copy(List<? super T> dst, List<? extends T> src) {
        for (T t : src) dst.add(t);
    }

    public void put(K key, V value) {
        store.computeIfAbsent(key, k -> new ArrayList<>()).add(value);
    }

    @Override
    public Iterator<Map.Entry<K, V>> iterator() {
        List<Map.Entry<K, V>> out = new ArrayList<>();
        for (Map.Entry<K, List<V>> e : store.entrySet()) {
            for (V v : e.getValue()) {
                out.add(Map.entry(e.getKey(), v));
            }
        }
        return out.iterator();
    }

    static <A, B, C> Function<A, C> compose(Function<? super A, ? extends B> f,
                                             Function<? super B, ? extends C> g) {
        return a -> g.apply(f.apply(a));
    }

    void misc() {
        List<String> empty = Collections.<String>emptyList();
        Map<String, Map<Integer, List<Set<String>>>> nested = new HashMap<>();
        List<int[]> arrays = new ArrayList<>();
        Class<?> wildcard = String.class;
        @SuppressWarnings("rawtypes") List raw = new ArrayList();
        Optional<? extends Number> maybe = Optional.of(1);
        boolean less = 1 < 2, more = 3 > 2;
        int shifted = 1 << 3 >> 1 >>> 1;
    }

    static class Node<T extends Node<T>> {
        T self() { return null; }
    }
}
