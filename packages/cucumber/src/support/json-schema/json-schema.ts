export type JsonType = 'string' | 'number' | 'boolean' | 'array' | 'object';

/** The part of JSON Schema the library publishes its files in: an editor reads it as it is. */
export interface JsonSchema {
  readonly $schema?: string;
  readonly $id?: string;
  readonly title?: string;
  readonly description?: string;
  readonly type: JsonType | readonly JsonType[];
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  /** `false` closes the object on its properties; a schema describes the values of keys the user names. */
  readonly additionalProperties?: false | JsonSchema;
  readonly items?: JsonSchema;
}

type TypesOf<Schema extends JsonSchema> = Schema['type'] extends readonly (infer Type)[] ? Type : Schema['type'];

type RequiredKeysOf<Schema> = Schema extends { readonly required: readonly (infer Key)[] } ? Key : never;

type ObjectOf<Schema> = Schema extends { readonly properties: infer Properties }
  ? { readonly [Key in keyof Properties as Key extends RequiredKeysOf<Schema> ? Key : never]: ValueOf<Properties[Key]> } & {
      readonly [Key in keyof Properties as Key extends RequiredKeysOf<Schema> ? never : Key]?: ValueOf<Properties[Key]>;
    }
  : Schema extends { readonly additionalProperties: infer Values }
    ? Readonly<Record<string, ValueOf<Values>>>
    : never;

type ValueOfType<Schema, Type> = Type extends 'string'
  ? Schema extends { readonly enum: readonly (infer Value)[] } ? Value : string
  : Type extends 'number' ? number
  : Type extends 'boolean' ? boolean
  : Type extends 'array' ? (Schema extends { readonly items: infer Items } ? readonly ValueOf<Items>[] : never)
  : Type extends 'object' ? ObjectOf<Schema>
  : never;

/** What a value the schema accepts is, so that the type and the published schema cannot part. */
export type ValueOf<Schema> = Schema extends JsonSchema ? ValueOfType<Schema, TypesOf<Schema>> : never;
