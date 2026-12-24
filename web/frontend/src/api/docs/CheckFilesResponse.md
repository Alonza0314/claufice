# CheckFilesResponse


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**existing** | **Array&lt;string&gt;** | Files that exist (an upload needs overwrite) | [default to undefined]
**blocked** | **Array&lt;string&gt;** | Paths that cannot be written (a folder there, or a parent is a file) | [default to undefined]

## Example

```typescript
import { CheckFilesResponse } from './api';

const instance: CheckFilesResponse = {
    existing,
    blocked,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
