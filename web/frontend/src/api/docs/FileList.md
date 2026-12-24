# FileList


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**path** | **string** | The folder listed, relative to the upload area | [default to undefined]
**entries** | [**Array&lt;FileEntry&gt;**](FileEntry.md) |  | [default to undefined]
**maxUploadBytes** | **number** | office.maxUploadMB in bytes, the most one upload may be | [default to undefined]

## Example

```typescript
import { FileList } from './api';

const instance: FileList = {
    path,
    entries,
    maxUploadBytes,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
