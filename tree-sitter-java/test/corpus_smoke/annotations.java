// Annotations: declarations, meta-annotations, element values, repeatable
// annotations and type annotations (JSR 308).
package demo.annotations;

import java.lang.annotation.*;
import java.util.List;

@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE_USE, ElementType.TYPE_PARAMETER, ElementType.METHOD})
@Documented
@interface NonNull {
    String value() default "";
    int priority() default 0;
    Class<?>[] groups() default {};
}

@Repeatable(Tags.class)
@interface Tag {
    String value();
}

@interface Tags {
    Tag[] value();
}

@interface Config {
    String name();
    String[] aliases() default {"a", "b"};
    ElementType kind() default ElementType.TYPE;
    int MAX = 10;
}

@Tag("service")
@Tag("cached")
@SuppressWarnings({"unchecked", "rawtypes"})
@Config(name = "svc", aliases = {"x"}, kind = ElementType.METHOD)
class Service<@NonNull T extends @NonNull Comparable<T>> {

    private @NonNull List<@NonNull String> names;
    private String @NonNull [] array;
    private java.lang.@NonNull Object qualified;

    @Override
    @Deprecated(since = "21", forRemoval = true)
    public @NonNull String toString() {
        return "Service";
    }

    void receiver(@NonNull Service<T> this, @NonNull(priority = 1) T value) throws @NonNull Exception {
        List<? extends @NonNull Number> nums = List.of();
        Object o = (@NonNull Object) value;
        var created = new @NonNull Object();
    }

    @SafeVarargs
    final void varargs(T @NonNull ... values) {}
}
