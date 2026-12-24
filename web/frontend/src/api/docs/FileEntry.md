# FileEntry


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**name** | **string** |  | [default to undefined]
**path** | **string** | Relative to the upload area | [default to undefined]
**type** | **string** |  | [default to undefined]
**size** | **number** | Bytes; 0 for a folder | [default to undefined]
**modifiedAt** | **string** |  | [default to undefined]

## Example

```typescript
import { FileEntry } from './api';

const instance: FileEntry = {
    name,
    path,
    type,
    size,
    modifiedAt,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
