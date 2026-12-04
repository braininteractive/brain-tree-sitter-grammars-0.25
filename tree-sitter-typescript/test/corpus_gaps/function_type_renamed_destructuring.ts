// Not fixed: a renamed binding in a destructured parameter of a function type
// (`{ strapi: Strapi }` reads as an object type).
export type ServiceFactory = ({ strapi: Strapi }) => Service;
