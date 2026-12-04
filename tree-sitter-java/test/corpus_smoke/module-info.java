/**
 * The inventory service module.
 */
@Deprecated(since = "9")
module com.example.inventory {
    requires java.sql;
    requires transitive com.example.core;
    requires static com.example.annotations;
    requires static transitive org.slf4j;

    exports com.example.inventory.api;
    exports com.example.inventory.spi to com.example.plugins, com.example.tests;

    opens com.example.inventory.model;
    opens com.example.inventory.internal to com.fasterxml.jackson.databind;

    uses com.example.inventory.spi.StockProvider;

    provides com.example.inventory.spi.StockProvider
        with com.example.inventory.impl.DbStockProvider,
             com.example.inventory.impl.CachedStockProvider;
}
